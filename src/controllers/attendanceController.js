/**
 * Attendance Controller
 * 
 * Handles HTTP requests for attendance operations:
 * - ADMS webhook receiver
 * - Mapping management
 * - Failed record management
 */

const admsService = require('../services/admsService');
const mappingService = require('../services/mappingService');
const hrappService = require('../services/hrappService');
const mondayService = require('../services/mondayService');
const retryService = require('../services/retryService');
const logger = require('../utils/logger');

/**
 * Handle ADMS webhook
 * 
 * POST /webhook/attendance
 * 
 * Receives attendance data from ADMS fingerprint devices,
 * normalizes it, maps employee IDs, and submits to HRAPP.
 */
async function handleWebhook(req, res) {
    try {
        // Handle both parsed JSON and raw text data (like PHP's php://input)
        let body = req.body;
        
        // If body is a string (raw text/plain), parse it as JSON
        if (typeof body === 'string') {
            try {
                body = JSON.parse(body);
            } catch (error) {
                logger.error('Failed to parse request body as JSON', { error: error.message });
                return res.status(400).json({
                    success: false,
                    message: 'Invalid JSON format',
                });
            }
        }

        // Log raw request for debugging
        logger.debug('Webhook received', {
            contentType: req.get('content-type'),
            bodyType: typeof body,
            bodyData: JSON.stringify(body)
        });

        // Validate webhook payload
        if (!admsService.validateWebhookPayload(body)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid webhook payload format',
            });
        }

        // Extract records
        const rawRecords = admsService.extractRecords(body);
        logger.attendance.received(rawRecords.length, 'ADMS webhook');

        if (rawRecords.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No records to process',
                processed: 0,
            });
        }

        // Normalize ADMS data
        const { valid: normalizedRecords, invalid: invalidRecords } =
            admsService.normalizeRecords(rawRecords);

        if (normalizedRecords.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No valid records after normalization',
                processed: 0,
                invalid: invalidRecords.length,
            });
        }

        // Map ADMS IDs to HRAPP IDs
        const { mapped, unmapped } = await mappingService.mapRecords(normalizedRecords);

        // Log unmapped records to Monday.com
        for (const record of unmapped) {
            await mondayService.createFailedRecord({
                ...record,
                errorReason: 'Employee mapping not found',
            });
        }

        if (mapped.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No mapped records to import',
                processed: 0,
                unmapped: unmapped.length,
            });
        }

        // Submit to HRAPP
        const result = await hrappService.importAttendance(mapped);

        // Process results
        const rejectedIndices = result.rejectedIds || [];
        const successCount = mapped.length - rejectedIndices.length;

        // Log successful records
        for (let i = 0; i < mapped.length; i++) {
            const record = mapped[i];
            const wasRejected = rejectedIndices.includes(i + 1); // HRAPP uses 1-indexed

            await mondayService.createAttendanceLog({
                employeeName: record.employeeName,
                admsEmployeeId: record.admsEmployeeId,
                hrappEmployeeId: record.hrappEmployeeId,
                punchTime: record.punchTime,
                status: record.status,
                machineId: record.machineId,
                success: !wasRejected,
            });

            // Create failed record for rejected ones
            if (wasRejected) {
                await mondayService.createFailedRecord({
                    ...record,
                    errorReason: result.message || 'HRAPP rejected the record',
                });
            }
        }

        logger.attendance.processed(
            rawRecords.length,
            successCount,
            rejectedIndices.length + unmapped.length
        );

        return res.status(200).json({
            success: result.success,
            message: result.message,
            processed: mapped.length,
            successful: successCount,
            rejected: rejectedIndices.length,
            unmapped: unmapped.length,
            invalid: invalidRecords.length,
        });

    } catch (error) {
        logger.error('Webhook processing error', { error: error.message, stack: error.stack });

        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error.message,
        });
    }
}

/**
 * Manual attendance sync
 * 
 * POST /api/attendance/sync
 * 
 * Manually trigger attendance import with provided records
 */
async function manualSync(req, res) {
    try {
        const { records } = req.body;

        if (!records || !Array.isArray(records)) {
            return res.status(400).json({
                success: false,
                message: 'Request body must contain records array',
            });
        }

        // Normalize if in ADMS format
        const { valid: normalizedRecords } = admsService.normalizeRecords(records);

        if (normalizedRecords.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No valid records found',
            });
        }

        // Map and import
        const { mapped, unmapped } = await mappingService.mapRecords(normalizedRecords);

        if (mapped.length === 0) {
            return res.status(200).json({
                success: false,
                message: 'No mapped employees found',
                unmapped: unmapped.map(r => r.admsEmployeeId),
            });
        }

        const result = await hrappService.importAttendance(mapped);

        return res.status(200).json({
            success: result.success,
            message: result.message,
            imported: mapped.length - (result.rejectedIds?.length || 0),
            rejected: result.rejectedIds || [],
            unmapped: unmapped.map(r => r.admsEmployeeId),
        });

    } catch (error) {
        logger.error('Manual sync error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Get failed records
 * 
 * GET /api/attendance/failed
 */
async function getFailedRecords(req, res) {
    try {
        const records = await mondayService.getPendingFailedRecords();

        return res.status(200).json({
            success: true,
            count: records.length,
            records,
        });
    } catch (error) {
        logger.error('Get failed records error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Retry failed records
 * 
 * POST /api/attendance/retry
 */
async function retryFailedRecords(req, res) {
    try {
        const result = await retryService.manualRetry();

        return res.status(200).json({
            success: true,
            message: 'Retry completed',
            ...result,
        });
    } catch (error) {
        logger.error('Retry error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Get employee mappings
 * 
 * GET /api/mappings
 */
async function getMappings(req, res) {
    try {
        const mappings = mappingService.getAllMappings();
        const stats = mappingService.getCacheStats();

        return res.status(200).json({
            success: true,
            count: mappings.length,
            cacheStats: stats,
            mappings,
        });
    } catch (error) {
        logger.error('Get mappings error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Sync mappings from HRAPP
 * 
 * POST /api/mappings/sync
 */
async function syncMappings(req, res) {
    try {
        const result = await mappingService.syncFromHrapp();

        return res.status(200).json({
            success: true,
            message: 'Sync completed',
            ...result,
        });
    } catch (error) {
        logger.error('Sync mappings error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Refresh mappings cache
 * 
 * POST /api/mappings/refresh
 */
async function refreshMappings(req, res) {
    try {
        const count = await mappingService.refreshCache();

        return res.status(200).json({
            success: true,
            message: 'Cache refreshed',
            mappingsLoaded: count,
        });
    } catch (error) {
        logger.error('Refresh mappings error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Debug: Get board columns
 * 
 * GET /api/debug/board-columns?board=mappings|failed|log
 */
async function getBoardColumns(req, res) {
    try {
        const { config } = require('../config/env');
        const boardType = req.query.board || 'mappings';

        let boardId;
        let boardName;

        switch (boardType) {
            case 'failed':
                boardId = config.monday.failedRecordsBoardId;
                boardName = 'Failed Records';
                break;
            case 'log':
                boardId = config.monday.attendanceLogBoardId;
                boardName = 'Attendance Log';
                break;
            case 'mappings':
            default:
                boardId = config.monday.mappingsBoardId;
                boardName = 'Employee Mappings';
                break;
        }

        if (!boardId) {
            return res.status(400).json({
                success: false,
                message: `Board ID not configured for: ${boardType}`,
            });
        }

        const columns = await mondayService.getBoardColumns(boardId);

        return res.status(200).json({
            success: true,
            boardName,
            boardId,
            columns,
        });
    } catch (error) {
        logger.error('Get board columns error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

/**
 * Debug: Get raw board data
 * 
 * GET /api/debug/raw-mappings
 */
async function getRawMappings(req, res) {
    try {
        const rawMappings = await mondayService.getAllEmployeeMappings();

        return res.status(200).json({
            success: true,
            count: rawMappings.length,
            mappings: rawMappings,
        });
    } catch (error) {
        logger.error('Get raw mappings error', { error: error.message });
        return res.status(500).json({
            success: false,
            message: error.message,
        });
    }
}

module.exports = {
    handleWebhook,
    manualSync,
    getFailedRecords,
    retryFailedRecords,
    getMappings,
    syncMappings,
    refreshMappings,
    getBoardColumns,
    getRawMappings,
};
