/**
 * HRAPP API Configuration
 * 
 * Contains all HRAPP-specific constants, endpoints, and GraphQL queries.
 * 
 * IMPORTANT: HRAPP uses GraphQL QUERY for attendance import, NOT mutation.
 * This is an intentional design by HRAPP - even though it's a write operation,
 * they expose it as a query. This is documented in their API specification.
 */

/**
 * Attendance Status Codes
 * These are the status codes used by HRAPP to differentiate check-in/check-out
 */
const ATTENDANCE_STATUS = {
  CHECK_IN: '91',   // Employee arrival/entry - must be string per HRAPP docs
  CHECK_OUT: '92',  // Employee departure/exit - must be string per HRAPP docs
};

/**
 * ADMS CheckingStatus to HRAPP Status mapping
 * ADMS sends: 0 = Check-in, 1 = Check-out
 * HRAPP expects: 91 = Check-in, 92 = Check-out
 */
const ADMS_TO_HRAPP_STATUS = {
  '0': ATTENDANCE_STATUS.CHECK_IN,   // ADMS 0 → HRAPP 91 (Check-in)
  '1': ATTENDANCE_STATUS.CHECK_OUT,  // ADMS 1 → HRAPP 92 (Check-out)
};

/**
 * GraphQL Queries
 * 
 * NOTE: These are QUERIES, not MUTATIONS!
 * HRAPP uses GraphQL queries for data import operations.
 * This is their API design choice - do not change to mutation.
 */
const GRAPHQL_QUERIES = {
  /**
   * Attendance Import Query
   * Used to submit attendance records to HRAPP
   * 
   * Variables:
   * - attendanceData: JSON object with numeric string keys ("0", "1", "2", ...)
   *   Each record contains: Status, MachineId, PunchTime, id, EmployeeId
   * 
   * Response:
   * - errorCode: Empty on success
   * - message: Human-readable status message
   * - data: Array of rejected record IDs (empty array = all successful)
   */
  ATTENDANCE_IMPORT: `query attendanceImport($attendanceData: JSON) { attendanceImport(attendanceData: $attendanceData) { errorCode message data }}`,

  /**
   * Get Biometric Integration IDs Query
   * Retrieves list of active employee biometric IDs from HRAPP
   * Used to sync employee mappings
   */
  GET_BIOMETRIC_IDS: `query GetBiometricIntegrationId {
  getBiometricIntegrationId {
    errorCode
    message
    biometricIds
  }
}`,
};

/**
 * OAuth Token Generation Mutation
 * Used to generate bearer tokens for API authentication
 */
const OAUTH_MUTATION = `mutation {
  generateOAuthToken(
    Org_Code: "%ORG_CODE%",
    API_KEY: "%API_KEY%",
    SECRET_KEY: "%SECRET_KEY%"
  ) {
    success
    message
    errorCode
    data {
      bearerToken
      tokenType
      expiresIn
      issuedAt
    }
  }
}`;

/**
 * Build the OAuth mutation with actual credentials
 */
function buildOAuthMutation(orgCode, apiKey, secretKey) {
  return OAUTH_MUTATION
    .replace('%ORG_CODE%', orgCode)
    .replace('%API_KEY%', apiKey)
    .replace('%SECRET_KEY%', secretKey);
}

/**
 * Build attendance data payload for HRAPP
 * 
 * @param {Array} records - Array of attendance records
 * @returns {Object} - Formatted attendanceData object with numeric string keys
 */
function buildAttendancePayload(records) {
  const attendanceData = {};

  records.forEach((record, index) => {
    attendanceData[String(index)] = {
      Status: String(record.status),       // HRAPP expects string: "91" or "92"
      MachineId: String(record.machineId), // HRAPP expects string
      PunchTime: record.punchTime,         // Already string: "YYYY-MM-DD HH:mm:ss"
      id: index + 1,                       // HRAPP expects number
      EmployeeId: String(record.hrappEmployeeId), // HRAPP expects string
    };
  });

  return attendanceData;
}

module.exports = {
  ATTENDANCE_STATUS,
  ADMS_TO_HRAPP_STATUS,
  GRAPHQL_QUERIES,
  buildOAuthMutation,
  buildAttendancePayload,
};
