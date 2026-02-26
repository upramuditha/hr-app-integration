/**
 * HRAPP API Service
 * 
 * Handles all communication with the HRAPP Attendance API.
 * 
 * IMPORTANT DESIGN NOTE:
 * ----------------------
 * HRAPP uses GraphQL QUERIES for attendance data import, NOT MUTATIONS.
 * This is intentional by HRAPP's API design - even though importing attendance
 * is a write operation, they expose it as a query endpoint.
 * 
 * DO NOT change these to mutations as it will break the integration.
 * This is documented in HRAPP's API_Integration_Document.md.
 */

const axios = require('axios');
const { config } = require('../config/env');
const { GRAPHQL_QUERIES, buildAttendancePayload } = require('../config/hrapp');
const { getToken, refreshToken } = require('./tokenService');
const logger = require('../utils/logger');

/**
 * Create axios instance with common configuration
 */
const hrappClient = axios.create({
    timeout: 60000, // 60 seconds for attendance imports (can be slow)
});

/**
 * Build headers for HRAPP API requests
 * 
 * Required headers per HRAPP documentation:
 * - Authorization: Bearer token
 * - Content-Type: application/json
 * - org_code: Organization code
 * - user_ip: Server IP address
 * 
 * @param {string} token - Bearer token
 * @returns {Object} - Headers object
 */
function buildHeaders(token) {
    return {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'text/plain',  // HRAPP requires text/plain, not application/json
        'org_code': config.hrapp.orgCode,
        'user_ip': config.server.serverIp,
    };
}

/**
 * Import attendance records to HRAPP
 * 
 * This function uses a GraphQL QUERY (not mutation) as per HRAPP API design.
 * 
 * @param {Array} records - Array of normalized attendance records
 *   Each record should have: { hrappEmployeeId, punchTime, status, machineId }
 * @returns {Promise<Object>} - Response with success status and rejected record IDs
 */
async function importAttendance(records) {
    if (!records || records.length === 0) {
        return { success: true, rejectedIds: [], message: 'No records to import' };
    }

    try {
        const token = await getToken();
        const attendanceData = buildAttendancePayload(records);

        // Build request body matching exact Postman format (query first, then variables)
        const requestBody = {
            query: GRAPHQL_QUERIES.ATTENDANCE_IMPORT,
            variables: {
                attendanceData,
            },
        };

        logger.debug('Sending attendance data to HRAPP', {
            recordCount: records.length,
            url: config.hrapp.attendanceUrl,
            payload: JSON.stringify(attendanceData),
        });

        // Send raw object - axios handles serialization (matches working test script)
        const response = await hrappClient.post(
            config.hrapp.attendanceUrl,
            requestBody,  // Raw object, let axios handle serialization
            { headers: buildHeaders(token) }
        );

        const result = response.data;

        // Check for GraphQL errors
        if (result.errors) {
            const errorMessage = result.errors[0]?.message || 'Unknown GraphQL error';
            logger.hrapp.apiError('attendanceImport', new Error(errorMessage));
            throw new Error(`HRAPP API error: ${errorMessage}`);
        }

        const importResult = result.data?.attendanceImport;

        if (!importResult) {
            throw new Error('Invalid response from HRAPP: missing attendanceImport data');
        }

        // Parse the response
        // - errorCode empty = success
        // - data array contains IDs of REJECTED records
        // - Empty data array means ALL records were imported successfully
        const rejectedIds = importResult.data || [];
        const success = rejectedIds.length === 0;

        if (success) {
            logger.hrapp.apiSuccess('attendanceImport', importResult.message);
        } else {
            // Some records were rejected
            // Map the numeric IDs back to original record indices
            logger.attendance.rejected(rejectedIds, importResult.message);
        }

        return {
            success,
            rejectedIds,
            message: importResult.message,
            errorCode: importResult.errorCode,
        };
    } catch (error) {
        // Handle 401 Unauthorized - token expired
        if (error.response?.status === 401) {
            logger.warn('Token expired, refreshing and retrying...');
            await refreshToken();
            // Retry once with new token
            return importAttendance(records);
        }

        logger.hrapp.apiError('attendanceImport', error);
        throw error;
    }
}

/**
 * Get biometric integration IDs from HRAPP
 * 
 * Retrieves the list of employee biometric IDs registered in HRAPP.
 * Used to sync employee mappings.
 * 
 * @returns {Promise<Array<string>>} - Array of biometric IDs
 */
async function getBiometricIds() {
    try {
        const token = await getToken();

        const requestBody = {
            query: GRAPHQL_QUERIES.GET_BIOMETRIC_IDS,
        };

        const response = await hrappClient.post(
            config.hrapp.attendanceUrl,
            requestBody,
            { headers: buildHeaders(token) }
        );

        const result = response.data;

        // Check for GraphQL errors
        if (result.errors) {
            const errorMessage = result.errors[0]?.message || 'Unknown error';
            throw new Error(`HRAPP API error: ${errorMessage}`);
        }

        const biometricResult = result.data?.getBiometricIntegrationId;

        if (!biometricResult) {
            throw new Error('Invalid response from HRAPP: missing getBiometricIntegrationId data');
        }

        if (biometricResult.errorCode) {
            throw new Error(`HRAPP error: ${biometricResult.message}`);
        }

        logger.hrapp.apiSuccess('getBiometricIntegrationId', biometricResult.message);

        return biometricResult.biometricIds || [];
    } catch (error) {
        // Handle 401 Unauthorized
        if (error.response?.status === 401) {
            await refreshToken();
            return getBiometricIds();
        }

        logger.hrapp.apiError('getBiometricIntegrationId', error);
        throw error;
    }
}

/**
 * Health check for HRAPP connectivity
 * Tests token generation capability
 * 
 * @returns {Promise<boolean>} - True if HRAPP is accessible
 */
async function healthCheck() {
    try {
        await getToken();
        return true;
    } catch (error) {
        return false;
    }
}

module.exports = {
    importAttendance,
    getBiometricIds,
    healthCheck,
};
