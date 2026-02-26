/**
 * ADMS Service
 * 
 * Handles normalization of data received from ADMS (Attendance Device Management System).
 * ADMS is the biometric fingerprint device middleware by VFT Technologies.
 * 
 * ADMS Webhook Data Format:
 * [
 *   {
 *     "EmpId": "20",              // Employee ID on the fingerprint device
 *     "AttTime": "2024-01-08 16:58:03",  // Attendance timestamp
 *     "CheckingStatus": "0",      // 0 = Check-in, 1 = Check-out
 *     "VerifyType": "1",          // Verification method (fingerprint, card, etc.)
 *     "DeviceID": "CLXK221260271" // Device serial number
 *   }
 * ]
 */

const { ADMS_TO_HRAPP_STATUS } = require('../config/hrapp');
const { parseAdmsDate, formatForHrapp, isFutureDate } = require('../utils/dateUtil');
const logger = require('../utils/logger');

/**
 * Normalize a single ADMS record to internal format
 * 
 * @param {Object} admsRecord - Raw ADMS record
 * @returns {Object|null} - Normalized record or null if invalid
 */
function normalizeRecord(admsRecord) {
    try {
        const {
            EmpId,
            AttTime,
            CheckingStatus,
            VerifyType,
            DeviceID,
        } = admsRecord;

        // Validate required fields
        if (!EmpId || !AttTime || CheckingStatus === undefined || !DeviceID) {
            logger.warn('ADMS record missing required fields', { admsRecord });
            return null;
        }

        // Parse and validate date
        const punchDate = parseAdmsDate(AttTime);

        // Reject future dates
        if (isFutureDate(punchDate)) {
            logger.warn('ADMS record has future date, rejecting', { AttTime });
            return null;
        }

        // Map ADMS status to HRAPP status
        const status = ADMS_TO_HRAPP_STATUS[String(CheckingStatus)];
        if (!status) {
            logger.warn('Unknown ADMS CheckingStatus', { CheckingStatus });
            return null;
        }

        return {
            admsEmployeeId: String(EmpId).trim(),
            punchTime: formatForHrapp(punchDate),
            status,
            machineId: DeviceID,
            verifyType: VerifyType,
            rawRecord: admsRecord,
        };
    } catch (error) {
        logger.error('Error normalizing ADMS record', { error: error.message, admsRecord });
        return null;
    }
}

/**
 * Normalize array of ADMS records
 * 
 * @param {Array} admsRecords - Array of raw ADMS records from webhook
 * @returns {Object} - { valid: Array, invalid: Array }
 */
function normalizeRecords(admsRecords) {
    if (!Array.isArray(admsRecords)) {
        // Single record case - ADMS sometimes sends single object
        if (typeof admsRecords === 'object' && admsRecords !== null) {
            admsRecords = [admsRecords];
        } else {
            return { valid: [], invalid: [] };
        }
    }

    const valid = [];
    const invalid = [];

    for (const record of admsRecords) {
        const normalized = normalizeRecord(record);
        if (normalized) {
            valid.push(normalized);
        } else {
            invalid.push(record);
        }
    }

    if (invalid.length > 0) {
        logger.warn(`${invalid.length} ADMS records could not be normalized`);
    }

    return { valid, invalid };
}

/**
 * Validate ADMS webhook payload structure
 * 
 * @param {any} payload - Request body from ADMS webhook
 * @returns {boolean} - True if valid structure
 */
function validateWebhookPayload(payload) {
    // ADMS sends an array of records
    if (Array.isArray(payload)) {
        return true;
    }

    // Sometimes it might be a single object
    if (typeof payload === 'object' && payload !== null) {
        // Check if it has ADMS record properties
        return payload.EmpId !== undefined && payload.AttTime !== undefined;
    }

    return false;
}

/**
 * Extract records from various ADMS webhook formats
 * 
 * @param {any} body - Request body
 * @returns {Array} - Array of ADMS records
 */
function extractRecords(body) {
    // Direct array of records
    if (Array.isArray(body)) {
        return body;
    }

    // Single record
    if (body && body.EmpId) {
        return [body];
    }

    // Wrapped in a 'records' property (alternative format)
    if (body && Array.isArray(body.records)) {
        return body.records;
    }

    // Wrapped in 'data' property
    if (body && Array.isArray(body.data)) {
        return body.data;
    }

    return [];
}

/**
 * Get punch type label for display
 * 
 * @param {string} status - HRAPP status code
 * @returns {string} - Human-readable punch type
 */
function getPunchTypeLabel(status) {
    switch (status) {
        case '91':
            return 'Check-in';
        case '92':
            return 'Check-out';
        default:
            return 'Unknown';
    }
}

module.exports = {
    normalizeRecord,
    normalizeRecords,
    validateWebhookPayload,
    extractRecords,
    getPunchTypeLabel,
};
