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
 * 6. Start HTTP and HTTPS servers
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const app = require('./app');
const { config, validateConfig } = require('./config/env');
const { getToken } = require('./services/tokenService');
const mappingService = require('./services/mappingService');
const retryService = require('./services/retryService');
const logger = require('./utils/logger');

const PORT = config.server.port;
const HTTPS_PORT = config.server.httpsPort;

/**
 * Get webhook URL based on domain or server IP
 */
function getWebhookUrl() {
    // Use domain if configured, otherwise use server IP
    const host = config.server.domain || config.server.serverIp;
    const protocol = config.server.useHttps ? 'https' : 'http';
    
    // If domain includes port or is a full URL, don't add port
    if (config.server.domain && (config.server.domain.includes(':') || config.server.domain.includes('/'))) {
        return `${protocol}://${config.server.domain}/webhook/attendance`;
    }
    
    // Otherwise, add the appropriate port
    const port = config.server.useHttps ? HTTPS_PORT : PORT;
    return `${protocol}://${host}:${port}/webhook/attendance`;
}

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
 * Start the HTTP and HTTPS servers
 */
async function startServer() {
    await initialize();

    // Start HTTP server
    const httpServer = http.createServer(app);
    httpServer.listen(PORT, () => {
        logger.info(`🌐 HTTP server running on port ${PORT}`);
    });

    // Try to start HTTPS server
    let httpsServer = null;
    const sslPath = path.join(__dirname, '..', 'ssl', 'server.pfx');

    if (fs.existsSync(sslPath)) {
        try {
            const httpsOptions = {
                pfx: fs.readFileSync(sslPath),
                passphrase: 'password123'
            };
            httpsServer = https.createServer(httpsOptions, app);
            httpsServer.listen(HTTPS_PORT, () => {
                logger.info(`🔒 HTTPS server running on port ${HTTPS_PORT}`);
            });
        } catch (error) {
            logger.warn(`⚠️ Failed to start HTTPS server: ${error.message}`);
        }
    } else {
        logger.warn('⚠️ SSL certificate not found. HTTPS not available.');
        logger.info('   To enable HTTPS, run: npm run generate-ssl');
    }

    // Get webhook URLs
    const webhookUrl = getWebhookUrl();
    const host = config.server.domain || config.server.serverIp;
    const httpUrl = `http://${host}:${PORT}`;
    const httpsUrl = httpsServer ? `https://${host}:${HTTPS_PORT}` : 'N/A';

    logger.info(`
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║   ADMS-HRAPP Integration Server                              ║
║                                                              ║
║   📍 Webhook URL: ${webhookUrl.padEnd(39)} ║
║                                                              ║
║   🌐 HTTP:  ${httpUrl.padEnd(46)} ║
║   🔒 HTTPS: ${httpsUrl.padEnd(46)} ║
║   ❤️  Health: /health                                         ║
║                                                              ║
║   Environment: ${config.server.nodeEnv.padEnd(38)}  ║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝
    `);

    // Graceful shutdown handling
    const gracefulShutdown = (signal) => {
        logger.info(`${signal} received. Shutting down gracefully...`);

        retryService.stopScheduledRetry();

        httpServer.close(() => {
            logger.info('HTTP server closed');
        });

        if (httpsServer) {
            httpsServer.close(() => {
                logger.info('HTTPS server closed');
            });
        }

        setTimeout(() => {
            process.exit(0);
        }, 1000);

        // Force close after 10 seconds
        setTimeout(() => {
            logger.error('Forced shutdown after timeout');
            process.exit(1);
        }, 10000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
        logger.error('Uncaught Exception', { error: error.message, stack: error.stack });
        gracefulShutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
        logger.error('Unhandled Rejection', { reason, promise });
    });
}

// Start the server
startServer().catch((error) => {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
});
