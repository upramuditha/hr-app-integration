/**
 * Environment Configuration
 * 
 * Loads and validates environment variables from .env file.
 * All configuration values are exported from this single source.
 */

require('dotenv').config();

const config = {
  // Server Configuration
  server: {
    port: parseInt(process.env.PORT, 10) || 3000,
    httpsPort: parseInt(process.env.HTTPS_PORT, 10) || 3443,
    nodeEnv: process.env.NODE_ENV || 'development',
    serverIp: process.env.SERVER_IP || '127.0.0.1',
    domain: process.env.DOMAIN || null,
    useHttps: process.env.USE_HTTPS === 'true',
  },

  // HRAPP Configuration
  hrapp: {
    orgCode: process.env.HRAPP_ORG_CODE,
    apiKey: process.env.HRAPP_API_KEY,
    secretKey: process.env.HRAPP_SECRET_KEY,
    oauthUrl: process.env.HRAPP_OAUTH_URL || 'https://api.hrapp.co/oauth/tokens',
    attendanceUrl: process.env.HRAPP_ATTENDANCE_URL || 'https://api.hrapp.co/attendance/attendanceimport',
  },

  // Monday.com Configuration
  monday: {
    apiToken: process.env.MONDAY_API_TOKEN,
    mappingsBoardId: process.env.MONDAY_MAPPINGS_BOARD_ID,
    failedRecordsBoardId: process.env.MONDAY_FAILED_RECORDS_BOARD_ID,
    attendanceLogBoardId: process.env.MONDAY_ATTENDANCE_LOG_BOARD_ID,
    apiUrl: 'https://api.monday.com/v2',
  },

  // Retry Configuration
  retry: {
    intervalMinutes: parseInt(process.env.RETRY_INTERVAL_MINUTES, 10) || 30,
    maxAttempts: parseInt(process.env.MAX_RETRY_ATTEMPTS, 10) || 5,
  },
};

/**
 * Validate required environment variables
 */
function validateConfig() {
  const required = [
    { key: 'HRAPP_ORG_CODE', value: config.hrapp.orgCode },
    { key: 'HRAPP_API_KEY', value: config.hrapp.apiKey },
    { key: 'HRAPP_SECRET_KEY', value: config.hrapp.secretKey },
    { key: 'MONDAY_API_TOKEN', value: config.monday.apiToken },
    { key: 'MONDAY_MAPPINGS_BOARD_ID', value: config.monday.mappingsBoardId },
  ];

  const missing = required.filter(item => !item.value);

  if (missing.length > 0) {
    const missingKeys = missing.map(item => item.key).join(', ');
    console.warn(`⚠️  Missing environment variables: ${missingKeys}`);
    console.warn('Please update your .env file with the required values.');
  }

  return missing.length === 0;
}

module.exports = {
  config,
  validateConfig,
};
