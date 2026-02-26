/**
 * Monday.com Integration Service
 * 
 * Handles all communication with Monday.com boards for:
 * - Employee ID mappings (ADMS → HRAPP)
 * - Failed record tracking
 * - Attendance logging
 */

const axios = require('axios');
const { config } = require('../config/env');
const { MONDAY_CONFIG, MONDAY_QUERIES } = require('../config/monday');
const { formatForMonday } = require('../utils/dateUtil');
const logger = require('../utils/logger');

/**
 * Create axios instance for Monday.com API
 */
const mondayClient = axios.create({
  baseURL: MONDAY_CONFIG.API_URL,
  headers: {
    'Content-Type': 'application/json',
    'API-Version': MONDAY_CONFIG.API_VERSION,
  },
  timeout: 30000,
});

/**
 * Execute a Monday.com GraphQL query
 * 
 * @param {string} query - GraphQL query string
 * @param {Object} variables - Query variables
 * @returns {Promise<Object>} - Query result
 */
async function executeQuery(query, variables = {}) {
  try {
    const response = await mondayClient.post(
      '',
      { query, variables },
      {
        headers: {
          'Authorization': config.monday.apiToken,
        },
      }
    );

    const result = response.data;

    if (result.errors) {
      const errorMessage = result.errors[0]?.message || 'Unknown Monday.com error';
      throw new Error(errorMessage);
    }

    return result.data;
  } catch (error) {
    logger.monday.queryError('executeQuery', error);
    throw error;
  }
}

// =====================================
// Employee Mappings Operations
// =====================================

/**
 * Get employee mapping by ADMS ID
 * 
 * @param {string} admsEmployeeId - ADMS employee ID
 * @returns {Promise<Object|null>} - Mapping object or null
 */
async function getEmployeeMapping(admsEmployeeId) {
  try {
    const query = `query {
      items_page_by_column_values(
        board_id: ${config.monday.mappingsBoardId},
        columns: [{column_id: "${MONDAY_CONFIG.MAPPINGS_COLUMNS.ADMS_ID}", column_values: ["${admsEmployeeId}"]}],
        limit: 1
      ) {
        items {
          id
          name
          column_values {
            id
            text
            value
          }
        }
      }
    }`;

    const result = await executeQuery(query);
    const items = result.items_page_by_column_values?.items || [];

    if (items.length === 0) {
      return null;
    }

    const item = items[0];
    const columnValues = {};

    for (const col of item.column_values) {
      columnValues[col.id] = col.text || col.value;
    }

    return {
      id: item.id,
      employeeName: item.name,
      admsEmployeeId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.ADMS_ID] || columnValues['text'],
      hrappEmployeeId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.HRAPP_ID] || columnValues['text0'],
      machineId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.MACHINE_ID] || columnValues['text1'],
    };
  } catch (error) {
    logger.monday.queryError('getEmployeeMapping', error);
    return null;
  }
}

/**
 * Get all employee mappings
 * 
 * @returns {Promise<Array>} - Array of mappings
 */
async function getAllEmployeeMappings() {
  try {
    const query = `query {
      boards(ids: [${config.monday.mappingsBoardId}]) {
        items_page(limit: 500) {
          items {
            id
            name
            column_values {
              id
              text
              value
            }
          }
        }
      }
    }`;

    const result = await executeQuery(query);
    const items = result.boards?.[0]?.items_page?.items || [];

    const mappings = items.map(item => {
      const columnValues = {};
      for (const col of item.column_values) {
        columnValues[col.id] = col.text || col.value;
      }

      return {
        id: item.id,
        employeeName: item.name,
        admsEmployeeId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.ADMS_ID] || null,
        hrappEmployeeId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.HRAPP_ID] || null,
        machineId: columnValues[MONDAY_CONFIG.MAPPINGS_COLUMNS.MACHINE_ID] || null,
      };
    });

    logger.monday.querySuccess('getAllEmployeeMappings', mappings.length);
    return mappings;
  } catch (error) {
    logger.monday.queryError('getAllEmployeeMappings', error);
    return [];
  }
}

/**
 * Create or update employee mapping
 * 
 * @param {Object} mapping - Mapping data
 * @returns {Promise<Object>} - Created/updated item
 */
async function upsertEmployeeMapping(mapping) {
  const { employeeName, admsEmployeeId, hrappEmployeeId, machineId } = mapping;

  // Check if mapping exists
  const existing = await getEmployeeMapping(admsEmployeeId);

  const columnValues = JSON.stringify({
    [MONDAY_CONFIG.MAPPINGS_COLUMNS.ADMS_ID]: admsEmployeeId,
    [MONDAY_CONFIG.MAPPINGS_COLUMNS.HRAPP_ID]: hrappEmployeeId,
    [MONDAY_CONFIG.MAPPINGS_COLUMNS.MACHINE_ID]: machineId || '',
    [MONDAY_CONFIG.MAPPINGS_COLUMNS.STATUS]: { label: MONDAY_CONFIG.STATUS_VALUES.ACTIVE },
    [MONDAY_CONFIG.MAPPINGS_COLUMNS.LAST_SYNC]: { date: formatForMonday(new Date()) },
  });

  if (existing) {
    // Update existing
    const query = `mutation {
      change_multiple_column_values(
        board_id: ${config.monday.mappingsBoardId},
        item_id: ${existing.id},
        column_values: ${JSON.stringify(columnValues)}
      ) {
        id
        name
      }
    }`;

    const result = await executeQuery(query);
    logger.monday.itemCreated('Employee Mappings', result.change_multiple_column_values.id);
    return result.change_multiple_column_values;
  } else {
    // Create new
    const query = `mutation {
      create_item(
        board_id: ${config.monday.mappingsBoardId},
        item_name: "${employeeName || `Employee ${admsEmployeeId}`}",
        column_values: ${JSON.stringify(columnValues)}
      ) {
        id
        name
      }
    }`;

    const result = await executeQuery(query);
    logger.monday.itemCreated('Employee Mappings', result.create_item.id);
    return result.create_item;
  }
}

// =====================================
// Failed Records Operations
// =====================================

/**
 * Create a failed record entry
 * 
 * @param {Object} record - Failed record data
 * @returns {Promise<Object>} - Created item
 */
async function createFailedRecord(record) {
  const {
    admsEmployeeId,
    hrappEmployeeId,
    punchTime,
    status,
    machineId,
    errorReason,
  } = record;

  // Monday.com uses index values for status columns (0 = Check-in, 1 = Check-out)
  const punchTypeIndex = status === '91'
    ? MONDAY_CONFIG.STATUS_VALUES.CHECK_IN
    : MONDAY_CONFIG.STATUS_VALUES.CHECK_OUT;

  const columnValues = JSON.stringify({
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.ADMS_EMP_ID]: admsEmployeeId,
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.HRAPP_EMP_ID]: hrappEmployeeId || 'NOT_MAPPED',
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.PUNCH_TIME]: { date: formatForMonday(punchTime) },
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.PUNCH_TYPE]: { index: punchTypeIndex },  // Use index instead of label
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.MACHINE_ID]: machineId,
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.ERROR_REASON]: { text: errorReason || 'Unknown error' },
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.RETRY_COUNT]: '0',
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.STATUS]: { label: MONDAY_CONFIG.STATUS_VALUES.PENDING },
  });

  try {
    const query = `mutation {
      create_item(
        board_id: ${config.monday.failedRecordsBoardId},
        item_name: "Failed: ${admsEmployeeId} @ ${punchTime}",
        column_values: ${JSON.stringify(columnValues)}
      ) {
        id
        name
      }
    }`;

    const result = await executeQuery(query);
    logger.monday.itemCreated('Failed Records', result.create_item.id);
    return result.create_item;
  } catch (error) {
    logger.monday.queryError('createFailedRecord', error);
    throw error;
  }
}

/**
 * Get all pending failed records
 * 
 * @returns {Promise<Array>} - Array of pending failed records
 */
async function getPendingFailedRecords() {
  try {
    const query = `query {
      items_page_by_column_values(
        board_id: ${config.monday.failedRecordsBoardId},
        columns: [{column_id: "${MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.STATUS}", column_values: ["${MONDAY_CONFIG.STATUS_VALUES.PENDING}"]}],
        limit: 100
      ) {
        items {
          id
          name
          column_values {
            id
            text
            value
          }
        }
      }
    }`;

    const result = await executeQuery(query);
    const items = result.items_page_by_column_values?.items || [];

    return items.map(item => {
      const columnValues = {};
      for (const col of item.column_values) {
        columnValues[col.id] = col.text || col.value;
      }

      return {
        id: item.id,
        name: item.name,
        admsEmployeeId: columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.ADMS_EMP_ID],
        hrappEmployeeId: columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.HRAPP_EMP_ID],
        punchTime: columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.PUNCH_TIME],
        // Parse status back from Monday.com - index 0 = Check-in (91), index 1 = Check-out (92)
        status: columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.PUNCH_TYPE]?.includes('Check-in') || columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.PUNCH_TYPE] === '0' ? '91' : '92',
        machineId: columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.MACHINE_ID],
        retryCount: parseInt(columnValues[MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.RETRY_COUNT] || '0', 10),
      };
    });
  } catch (error) {
    logger.monday.queryError('getPendingFailedRecords', error);
    return [];
  }
}

/**
 * Update failed record status
 * 
 * @param {string} itemId - Monday.com item ID
 * @param {string} status - New status
 * @param {number} retryCount - Updated retry count
 */
async function updateFailedRecordStatus(itemId, status, retryCount) {
  const columnValues = JSON.stringify({
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.STATUS]: { label: status },
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.RETRY_COUNT]: String(retryCount),
    [MONDAY_CONFIG.FAILED_RECORDS_COLUMNS.LAST_RETRY]: { date: formatForMonday(new Date()) },
  });

  try {
    const query = `mutation {
      change_multiple_column_values(
        board_id: ${config.monday.failedRecordsBoardId},
        item_id: ${itemId},
        column_values: ${JSON.stringify(columnValues)}
      ) {
        id
      }
    }`;

    await executeQuery(query);
  } catch (error) {
    logger.monday.queryError('updateFailedRecordStatus', error);
    throw error;
  }
}

// =====================================
// Attendance Log Operations
// =====================================

/**
 * Create attendance log entry
 * 
 * @param {Object} entry - Attendance log data
 * @returns {Promise<Object>} - Created item
 */
async function createAttendanceLog(entry) {
  const {
    employeeName,
    admsEmployeeId,
    hrappEmployeeId,
    punchTime,
    status,
    machineId,
    success,
  } = entry;

  // Monday.com uses index values for status columns (0 = Check-in, 1 = Check-out)
  const punchTypeIndex = status === '91'
    ? MONDAY_CONFIG.STATUS_VALUES.CHECK_IN
    : MONDAY_CONFIG.STATUS_VALUES.CHECK_OUT;

  const responseLabel = success
    ? MONDAY_CONFIG.STATUS_VALUES.SUCCESS
    : MONDAY_CONFIG.STATUS_VALUES.REJECTED;

  const columnValues = JSON.stringify({
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.EMPLOYEE_NAME]: employeeName || '',
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.ADMS_ID]: admsEmployeeId,
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.HRAPP_ID]: hrappEmployeeId,
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.PUNCH_TIME]: { date: formatForMonday(punchTime) },
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.PUNCH_TYPE]: { index: punchTypeIndex },  // Use index instead of label
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.MACHINE_ID]: machineId,
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.HRAPP_RESPONSE]: { label: responseLabel },
    [MONDAY_CONFIG.ATTENDANCE_LOG_COLUMNS.PROCESSED_AT]: { date: formatForMonday(new Date()) },
  });

  try {
    const query = `mutation {
      create_item(
        board_id: ${config.monday.attendanceLogBoardId},
        item_name: "${admsEmployeeId} - ${punchTime}",
        column_values: ${JSON.stringify(columnValues)}
      ) {
        id
        name
      }
    }`;

    const result = await executeQuery(query);
    return result.create_item;
  } catch (error) {
    logger.monday.queryError('createAttendanceLog', error);
    // Don't throw - logging should not break the main flow
    return null;
  }
}

/**
 * Get board columns (utility for debugging)
 * 
 * @param {string} boardId - Board ID
 * @returns {Promise<Array>} - Array of columns
 */
async function getBoardColumns(boardId) {
  try {
    const query = `query {
      boards(ids: [${boardId}]) {
        columns {
          id
          title
          type
        }
      }
    }`;

    const result = await executeQuery(query);
    return result.boards?.[0]?.columns || [];
  } catch (error) {
    logger.monday.queryError('getBoardColumns', error);
    return [];
  }
}

/**
 * Health check for Monday.com connectivity
 * 
 * @returns {Promise<boolean>} - True if connected
 */
async function healthCheck() {
  try {
    const query = `query { me { id name } }`;
    const result = await executeQuery(query);
    return !!result.me;
  } catch (error) {
    return false;
  }
}

module.exports = {
  // Mappings
  getEmployeeMapping,
  getAllEmployeeMappings,
  upsertEmployeeMapping,

  // Failed Records
  createFailedRecord,
  getPendingFailedRecords,
  updateFailedRecordStatus,

  // Attendance Log
  createAttendanceLog,

  // Utilities
  getBoardColumns,
  healthCheck,
};
