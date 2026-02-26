/**
 * Winston Logger Configuration
 * 
 * Provides structured logging with:
 * - Console output (with colors in development)
 * - File output (separate files for errors and combined logs)
 * - JSON format for production
 */

const winston = require('winston');
const path = require('path');
const { config } = require('../config/env');

// Define log directory
const logDir = path.join(process.cwd(), 'logs');

// Custom format for console output
const consoleFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.colorize(),
    winston.format.printf(({ level, message, timestamp, ...meta }) => {
        const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
        return `${timestamp} [${level}]: ${message}${metaStr}`;
    })
);

// JSON format for file output
const fileFormat = winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.errors({ stack: true }),
    winston.format.json()
);

// Create logger instance
const logger = winston.createLogger({
    level: config.server.nodeEnv === 'production' ? 'info' : 'debug',
    format: fileFormat,
    defaultMeta: { service: 'adms-hrapp-integration' },
    transports: [
        // Write all logs with level 'error' to error.log
        new winston.transports.File({
            filename: path.join(logDir, 'error.log'),
            level: 'error',
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        }),
        // Write all logs to combined.log
        new winston.transports.File({
            filename: path.join(logDir, 'combined.log'),
            maxsize: 5242880, // 5MB
            maxFiles: 5,
        }),
    ],
});

// Add console transport for non-production environments
if (config.server.nodeEnv !== 'production') {
    logger.add(
        new winston.transports.Console({
            format: consoleFormat,
        })
    );
} else {
    // In production, still log to console but in JSON format
    logger.add(
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.timestamp(),
                winston.format.json()
            ),
        })
    );
}

/**
 * Log attendance processing events
 */
logger.attendance = {
    received: (recordCount, source) => {
        logger.info('Attendance records received', {
            event: 'attendance_received',
            recordCount,
            source,
        });
    },

    processed: (recordCount, successCount, failedCount) => {
        logger.info('Attendance records processed', {
            event: 'attendance_processed',
            recordCount,
            successCount,
            failedCount,
        });
    },

    rejected: (recordIds, reason) => {
        logger.warn('Attendance records rejected by HRAPP', {
            event: 'attendance_rejected',
            recordIds,
            reason,
        });
    },

    unmapped: (admsId) => {
        logger.warn('Employee mapping not found', {
            event: 'mapping_not_found',
            admsEmployeeId: admsId,
        });
    },
};

/**
 * Log HRAPP API events
 */
logger.hrapp = {
    tokenGenerated: (expiresIn) => {
        logger.info('HRAPP OAuth token generated', {
            event: 'token_generated',
            expiresIn,
        });
    },

    tokenRefreshed: () => {
        logger.info('HRAPP OAuth token refreshed', {
            event: 'token_refreshed',
        });
    },

    apiError: (endpoint, error) => {
        logger.error('HRAPP API error', {
            event: 'hrapp_api_error',
            endpoint,
            error: error.message,
            stack: error.stack,
        });
    },

    apiSuccess: (endpoint, message) => {
        logger.debug('HRAPP API call successful', {
            event: 'hrapp_api_success',
            endpoint,
            message,
        });
    },
};

/**
 * Log Monday.com events
 */
logger.monday = {
    querySuccess: (operation, itemCount) => {
        logger.debug('Monday.com query successful', {
            event: 'monday_query_success',
            operation,
            itemCount,
        });
    },

    queryError: (operation, error) => {
        logger.error('Monday.com query error', {
            event: 'monday_query_error',
            operation,
            error: error.message,
        });
    },

    itemCreated: (boardName, itemId) => {
        logger.info('Monday.com item created', {
            event: 'monday_item_created',
            boardName,
            itemId,
        });
    },
};

/**
 * Log retry events
 */
logger.retry = {
    scheduled: (recordCount) => {
        logger.info('Retry scheduled', {
            event: 'retry_scheduled',
            recordCount,
        });
    },

    executed: (recordCount, successCount) => {
        logger.info('Retry executed', {
            event: 'retry_executed',
            recordCount,
            successCount,
        });
    },

    maxAttemptsReached: (recordId) => {
        logger.warn('Max retry attempts reached', {
            event: 'max_retries_reached',
            recordId,
        });
    },
};

module.exports = logger;
