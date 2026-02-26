/**
 * Attendance Routes
 * 
 * API endpoints for attendance operations
 */

const express = require('express');
const attendanceController = require('../controllers/attendanceController');

const router = express.Router();

// =====================================
// Webhook Endpoint
// =====================================

/**
 * ADMS Webhook Receiver
 * 
 * POST /webhook/attendance
 * 
 * Receives attendance punch data from ADMS fingerprint devices.
 * 
 * Expected payload (ADMS format):
 * [
 *   {
 *     "EmpId": "20",
 *     "AttTime": "2024-01-08 16:58:03",
 *     "CheckingStatus": "0",
 *     "VerifyType": "1",
 *     "DeviceID": "CLXK221260271"
 *   }
 * ]
 */
router.post('/webhook/attendance', attendanceController.handleWebhook);

// =====================================
// Attendance Management
// =====================================

/**
 * Manual Attendance Sync
 * 
 * POST /api/attendance/sync
 * 
 * Manually import attendance records.
 * Useful for testing or batch imports.
 */
router.post('/api/attendance/sync', attendanceController.manualSync);

/**
 * Get Failed Records
 * 
 * GET /api/attendance/failed
 * 
 * Retrieve list of failed attendance records pending retry.
 */
router.get('/api/attendance/failed', attendanceController.getFailedRecords);

/**
 * Retry Failed Records
 * 
 * POST /api/attendance/retry
 * 
 * Manually trigger retry of all pending failed records.
 */
router.post('/api/attendance/retry', attendanceController.retryFailedRecords);

// =====================================
// Mapping Management
// =====================================

/**
 * Get Employee Mappings
 * 
 * GET /api/mappings
 * 
 * Retrieve all employee ID mappings (ADMS → HRAPP).
 */
router.get('/api/mappings', attendanceController.getMappings);

/**
 * Sync Mappings from HRAPP
 * 
 * POST /api/mappings/sync
 * 
 * Fetch biometric IDs from HRAPP and compare with mappings.
 */
router.post('/api/mappings/sync', attendanceController.syncMappings);

/**
 * Refresh Mappings Cache
 * 
 * POST /api/mappings/refresh
 * 
 * Force reload of mappings from Monday.com into cache.
 */
router.post('/api/mappings/refresh', attendanceController.refreshMappings);

// =====================================
// Debug Endpoints
// =====================================

/**
 * Get Board Columns
 * 
 * GET /api/debug/board-columns
 */
router.get('/api/debug/board-columns', attendanceController.getBoardColumns);

/**
 * Get Raw Mappings Data
 * 
 * GET /api/debug/raw-mappings
 */
router.get('/api/debug/raw-mappings', attendanceController.getRawMappings);

module.exports = router;
