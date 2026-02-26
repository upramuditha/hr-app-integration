/**
 * Monday.com Configuration
 * 
 * Column IDs and board configuration for Monday.com integration.
 * These column IDs should match the columns created in your Monday.com boards.
 * 
 * NOTE: You may need to update these column IDs after creating your boards.
 * Use the Monday.com API or browser dev tools to find the actual column IDs.
 */

const MONDAY_CONFIG = {
  // API Configuration
  API_URL: 'https://api.monday.com/v2',
  API_VERSION: '2024-01',

  /**
   * Employee Mappings Board Columns
   * Board: ADMS Employee Mappings
   * 
   * NOTE: These IDs are specific to your Monday.com board.
   * Updated based on actual column IDs from your board.
   */
  MAPPINGS_COLUMNS: {
    NAME: 'name',                    // Built-in name column
    ADMS_ID: 'text_mkza4ck8',        // ADMS Employee ID (Text column)
    HRAPP_ID: 'text_mkzabf5z',       // HRAPP Biometric ID (Text column)
    MACHINE_ID: 'text_mkza5skz',     // Machine ID (Text column)
    STATUS: 'color_mkzaevm5',        // Active/Inactive (Status column)
    LAST_SYNC: 'date_mkzabh7m',      // Last sync date (Date column)
  },

  /**
   * Failed Records Board Columns
   * Board: ADMS Failed Records
   * 
   * NOTE: These IDs are specific to your Monday.com board.
   */
  FAILED_RECORDS_COLUMNS: {
    NAME: 'name',                        // Record identifier
    ADMS_EMP_ID: 'text_mkzadbdf',         // ADMS Employee ID
    HRAPP_EMP_ID: 'text_mkza8tdj',        // HRAPP Employee ID
    PUNCH_TIME: 'date_mkzaa2pv',          // Punch timestamp
    PUNCH_TYPE: 'color_mkzawfm9',         // Check-in/Check-out
    MACHINE_ID: 'text_mkza4p1h',          // Machine ID
    ERROR_REASON: 'long_text_mkza59n8',   // Error description
    RETRY_COUNT: 'numeric_mkza3jw9',      // Retry attempt count
    STATUS: 'color_mkza56mr',             // Pending/Retrying/Failed/Resolved
    LAST_RETRY: 'date_mkzay5wa',          // Last retry date
  },

  /**
   * Attendance Log Board Columns
   * Board: ADMS Attendance Log
   * 
   * NOTE: These IDs are specific to your Monday.com board.
   */
  ATTENDANCE_LOG_COLUMNS: {
    NAME: 'name',                         // Log entry ID
    EMPLOYEE_NAME: 'text_mkza8g9y',       // Employee name
    ADMS_ID: 'text_mkzaqfbd',             // ADMS ID
    HRAPP_ID: 'text_mkzabsba',            // HRAPP ID
    PUNCH_TIME: 'date_mkzafx4j',          // Attendance timestamp
    PUNCH_TYPE: 'color_mkzam5p1',         // Check-in/Check-out
    MACHINE_ID: 'text_mkzazy6c',          // Device ID
    HRAPP_RESPONSE: 'color_mkzapbw',      // Success/Rejected
    PROCESSED_AT: 'date_mkza84zz',        // Processing timestamp
  },

  /**
   * Status Column Values
   * These are the label values for status columns
   * 
   * IMPORTANT: Monday.com uses index-based status values in some cases.
   * The actual board has statuses indexed as: {0: Check-in (91), 1: Check-out (92)}
   * We use index numbers instead of label names where Monday.com requires it.
   */
  STATUS_VALUES: {
    // Mapping Status
    ACTIVE: 'Active',
    INACTIVE: 'Inactive',

    // Punch Type - using index values based on Monday.com board configuration
    CHECK_IN: 0,  // Index 0 maps to "Check-in (91)"
    CHECK_OUT: 1, // Index 1 maps to "Check-out (92)"

    // Failed Record Status
    PENDING: 'Pending',
    RETRYING: 'Retrying',
    FAILED: 'Failed',
    RESOLVED: 'Resolved',

    // HRAPP Response Status
    SUCCESS: 'Success',
    REJECTED: 'Rejected',
  },
};

/**
 * GraphQL Queries for Monday.com
 */
const MONDAY_QUERIES = {
  /**
   * Query items from a board
   */
  GET_ITEMS: `query ($boardId: ID!, $limit: Int) {
    boards(ids: [$boardId]) {
      items_page(limit: $limit) {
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
  }`,

  /**
   * Query items with specific column value (for searching)
   */
  GET_ITEMS_BY_COLUMN: `query ($boardId: ID!, $columnId: String!, $columnValue: String!) {
    items_page_by_column_values(
      board_id: $boardId,
      columns: [{column_id: $columnId, column_values: [$columnValue]}],
      limit: 10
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
  }`,

  /**
   * Create a new item
   */
  CREATE_ITEM: `mutation ($boardId: ID!, $itemName: String!, $columnValues: JSON!) {
    create_item(board_id: $boardId, item_name: $itemName, column_values: $columnValues) {
      id
      name
    }
  }`,

  /**
   * Update an existing item
   */
  UPDATE_ITEM: `mutation ($boardId: ID!, $itemId: ID!, $columnValues: JSON!) {
    change_multiple_column_values(board_id: $boardId, item_id: $itemId, column_values: $columnValues) {
      id
      name
    }
  }`,

  /**
   * Delete an item
   */
  DELETE_ITEM: `mutation ($itemId: ID!) {
    delete_item(item_id: $itemId) {
      id
    }
  }`,

  /**
   * Get board columns (useful for finding column IDs)
   */
  GET_BOARD_COLUMNS: `query ($boardId: ID!) {
    boards(ids: [$boardId]) {
      columns {
        id
        title
        type
      }
    }
  }`,
};

module.exports = {
  MONDAY_CONFIG,
  MONDAY_QUERIES,
};
