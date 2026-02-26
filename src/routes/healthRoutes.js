/**
 * Health Check Routes
 * 
 * Endpoints for monitoring service health and readiness.
 */

const express = require('express');
const { isTokenValid } = require('../services/tokenService');
const hrappService = require('../services/hrappService');
const mondayService = require('../services/mondayService');
const retryService = require('../services/retryService');
const mappingService = require('../services/mappingService');

const router = express.Router();

/**
 * Basic Health Check
 * 
 * GET /health
 * 
 * Returns basic server health status.
 * Used by load balancers and monitoring systems.
 */
router.get('/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
    });
});

/**
 * Readiness Check
 * 
 * GET /health/ready
 * 
 * Checks if the service is ready to handle requests.
 * Verifies connectivity to all external dependencies.
 */
router.get('/health/ready', async (req, res) => {
    const checks = {
        hrapp: false,
        monday: false,
        token: false,
    };

    try {
        // Check HRAPP connectivity
        checks.hrapp = await hrappService.healthCheck();
    } catch (error) {
        checks.hrapp = false;
    }

    try {
        // Check Monday.com connectivity
        checks.monday = await mondayService.healthCheck();
    } catch (error) {
        checks.monday = false;
    }

    // Check token status
    checks.token = isTokenValid();

    const allHealthy = checks.hrapp && checks.monday;

    res.status(allHealthy ? 200 : 503).json({
        status: allHealthy ? 'ready' : 'not_ready',
        timestamp: new Date().toISOString(),
        checks,
    });
});

/**
 * Detailed Status
 * 
 * GET /health/status
 * 
 * Returns detailed status of all service components.
 */
router.get('/health/status', async (req, res) => {
    const status = {
        server: {
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            timestamp: new Date().toISOString(),
        },
        retry: retryService.getStatus(),
        mappings: mappingService.getCacheStats(),
        token: {
            valid: isTokenValid(),
        },
    };

    res.status(200).json(status);
});

module.exports = router;
