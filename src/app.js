/**
 * Express Application Configuration
 * 
 * Sets up the Express app with all middleware and routes.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const attendanceRoutes = require('./routes/attendanceRoutes');
const healthRoutes = require('./routes/healthRoutes');
const logger = require('./utils/logger');

const app = express();

// =====================================
// Security Middleware
// =====================================

// Helmet for security headers
app.use(helmet());

// CORS configuration
app.use(cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
}));

// =====================================
// Body Parsing Middleware
// =====================================

// Parse JSON bodies
app.use(express.json({ limit: '10mb' }));

// Parse URL-encoded bodies
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Parse text/plain (some ADMS devices might send this)
app.use(express.text({ type: 'text/plain' }));

// =====================================
// Request Logging
// =====================================

app.use((req, res, next) => {
    const start = Date.now();

    res.on('finish', () => {
        const duration = Date.now() - start;

        // Skip health check logging to reduce noise
        if (!req.path.startsWith('/health')) {
            logger.debug('HTTP Request', {
                method: req.method,
                path: req.path,
                status: res.statusCode,
                duration: `${duration}ms`,
                ip: req.ip,
            });
        }
    });

    next();
});

// =====================================
// Routes
// =====================================

// Health check routes
app.use('/', healthRoutes);

// Attendance routes
app.use('/', attendanceRoutes);

// =====================================
// 404 Handler
// =====================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Endpoint not found',
        path: req.path,
    });
});

// =====================================
// Error Handler
// =====================================

app.use((err, req, res, next) => {
    logger.error('Unhandled error', {
        error: err.message,
        stack: err.stack,
        path: req.path,
        method: req.method,
    });

    // Don't leak error details in production
    const errorMessage = process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : err.message;

    res.status(err.status || 500).json({
        success: false,
        message: errorMessage,
    });
});

module.exports = app;
