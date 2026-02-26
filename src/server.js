/**
 * Server Entry Point
 * 
 * Initializes and starts the ADMS-HRAPP Integration Server.
 * 
 * Startup sequence:
 * 1. Load environment configuration
 * 2. Validate required config
 * 3. Initialize OAuth token
 * 4. Load employee mappings
 * 5. Start retry scheduler
 * 6. Start server
 */

const app = require('./app');
const { config, validateConfig } = require('./config/env');
const { getToken } = require('./services/tokenService');
const mappingService = require('./services/mappingService');
const retryService = require('./services/retryService');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;

/**
 * Initialize all services before starting the server
 */
async function initialize() {
    logger.info('🚀 Starting ADMS-HRAPP Integration Server...');

    // Validate configuration
    const configValid = validateConfig();
    if (!configValid) {
        logger.warn('⚠️  Some configuration is missing. Server will start but some features may not work.');
    }

    try {
        // Pre-generate OAuth token
        logger.info('📝 Generating HRAPP OAuth token...');
        await getToken();
        logger.info('✅ OAuth token generated successfully');
    } catch (error) {
        logger.error('❌ Failed to generate OAuth token', { error: error.message });
        logger.warn('Server will start but HRAPP integration may fail until token is obtained');
    }

    try {
        // Load employee mappings from Monday.com
        logger.info('📋 Loading employee mappings from Monday.com...');
        const mappingsCount = await mappingService.loadMappings();
        logger.info(`✅ Loaded ${mappingsCount} employee mappings`);
    } catch (error) {
        logger.error('❌ Failed to load employee mappings', { error: error.message });
        logger.warn('Mappings will be fetched on-demand');
    }

    // Start retry scheduler
    retryService.startScheduledRetry();
    logger.info(`⏰ Retry scheduler started (every ${config.retry.intervalMinutes} minutes)`);
}

/**
 * Start the server
 */
async function startServer() {
    await initialize();

    app.listen(PORT, () => {
        logger.info(`✅ Server is listening on port ${PORT}`);
        logger.info(`📍 Webhook URL: http://localhost:${PORT}/webhook/attendance`);
        logger.info(`❤️  Health Check: http://localhost:${PORT}/health`);
        logger.info(`🌍 Environment: ${config.server.nodeEnv}`);
    });
}

// Start the server
startServer().catch((error) => {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
});
