/**
 * Retry Service
 * 
 * Handles retry logic for failed attendance records.
 * Uses node-cron for scheduled retries.
 * 
 * Features:
 * - Scheduled automatic retries
 * - Maximum retry attempt tracking
 * - Manual retry trigger
 */

const cron = require('node-cron');
const { config } = require('../config/env');
const mondayService = require('./mondayService');
const hrappService = require('./hrappService');
const { MONDAY_CONFIG } = require('../config/monday');
const logger = require('../utils/logger');

let retryJob = null;

/**
 * Process a batch of failed records
 * 
 * @param {Array} records - Failed records to retry
 * @returns {Promise<Object>} - { success: number, failed: number }
 */
async function processRetryBatch(records) {
    let successCount = 0;
    let failedCount = 0;

    for (const record of records) {
        try {
            // Skip if max retries exceeded
            if (record.retryCount >= config.retry.maxAttempts) {
                await mondayService.updateFailedRecordStatus(
                    record.id,
                    MONDAY_CONFIG.STATUS_VALUES.FAILED,
                    record.retryCount
                );
                logger.retry.maxAttemptsReached(record.id);
                failedCount++;
                continue;
            }

            // Mark as retrying
            await mondayService.updateFailedRecordStatus(
                record.id,
                MONDAY_CONFIG.STATUS_VALUES.RETRYING,
                record.retryCount + 1
            );

            // Attempt to import to HRAPP
            const result = await hrappService.importAttendance([{
                hrappEmployeeId: record.hrappEmployeeId,
                punchTime: record.punchTime,
                status: record.status,
                machineId: record.machineId,
            }]);

            if (result.success) {
                // Mark as resolved
                await mondayService.updateFailedRecordStatus(
                    record.id,
                    MONDAY_CONFIG.STATUS_VALUES.RESOLVED,
                    record.retryCount + 1
                );
                successCount++;
            } else {
                // Still failing - update retry count
                await mondayService.updateFailedRecordStatus(
                    record.id,
                    MONDAY_CONFIG.STATUS_VALUES.PENDING,
                    record.retryCount + 1
                );
                failedCount++;
            }
        } catch (error) {
            logger.error('Error retrying record', {
                recordId: record.id,
                error: error.message
            });

            // Update retry count even on error
            try {
                await mondayService.updateFailedRecordStatus(
                    record.id,
                    MONDAY_CONFIG.STATUS_VALUES.PENDING,
                    record.retryCount + 1
                );
            } catch (updateError) {
                logger.error('Failed to update retry count', { error: updateError.message });
            }

            failedCount++;
        }
    }

    return { successCount, failedCount };
}

/**
 * Run retry job
 * Fetches pending failed records and attempts to retry them
 */
async function runRetryJob() {
    try {
        logger.info('Starting retry job...');

        const pendingRecords = await mondayService.getPendingFailedRecords();

        if (pendingRecords.length === 0) {
            logger.info('No pending records to retry');
            return { successCount: 0, failedCount: 0, total: 0 };
        }

        logger.retry.scheduled(pendingRecords.length);

        const result = await processRetryBatch(pendingRecords);

        logger.retry.executed(pendingRecords.length, result.successCount);

        return {
            ...result,
            total: pendingRecords.length,
        };
    } catch (error) {
        logger.error('Retry job failed', { error: error.message });
        throw error;
    }
}

/**
 * Start the scheduled retry job
 * Runs every N minutes as configured
 */
function startScheduledRetry() {
    if (retryJob) {
        logger.warn('Retry job already running');
        return;
    }

    const intervalMinutes = config.retry.intervalMinutes;
    const cronExpression = `*/${intervalMinutes} * * * *`;

    retryJob = cron.schedule(cronExpression, async () => {
        await runRetryJob();
    });

    logger.info(`Scheduled retry job started (every ${intervalMinutes} minutes)`);
}

/**
 * Stop the scheduled retry job
 */
function stopScheduledRetry() {
    if (retryJob) {
        retryJob.stop();
        retryJob = null;
        logger.info('Scheduled retry job stopped');
    }
}

/**
 * Manual retry trigger
 * Use for immediate retry of all pending records
 */
async function manualRetry() {
    return runRetryJob();
}

/**
 * Get retry job status
 */
function getStatus() {
    return {
        isRunning: retryJob !== null,
        intervalMinutes: config.retry.intervalMinutes,
        maxAttempts: config.retry.maxAttempts,
    };
}

module.exports = {
    startScheduledRetry,
    stopScheduledRetry,
    manualRetry,
    getStatus,
    runRetryJob,
};
