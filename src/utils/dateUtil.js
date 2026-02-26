/**
 * Date Utility Functions
 * 
 * Provides date formatting and validation utilities for HRAPP integration.
 * HRAPP expects dates in format: "YYYY-MM-DD HH:mm:ss"
 */

/**
 * Format a date to HRAPP format
 * 
 * @param {Date|string} date - Date to format
 * @returns {string} - Formatted date string "YYYY-MM-DD HH:mm:ss"
 */
function formatForHrapp(date) {
    const d = new Date(date);

    if (isNaN(d.getTime())) {
        throw new Error(`Invalid date: ${date}`);
    }

    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');

    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * Parse ADMS date format to Date object
 * ADMS sends: "2024-01-08 16:58:03"
 * 
 * @param {string} dateStr - ADMS date string
 * @returns {Date} - Parsed Date object
 */
function parseAdmsDate(dateStr) {
    const date = new Date(dateStr.replace(' ', 'T'));

    if (isNaN(date.getTime())) {
        throw new Error(`Invalid ADMS date format: ${dateStr}`);
    }

    return date;
}

/**
 * Check if a date is in the future
 * HRAPP does not accept future dates
 * 
 * @param {Date|string} date - Date to check
 * @returns {boolean} - True if date is in the future
 */
function isFutureDate(date) {
    const d = new Date(date);
    const now = new Date();
    return d > now;
}

/**
 * Check if a date is today
 * 
 * @param {Date|string} date - Date to check
 * @returns {boolean} - True if date is today
 */
function isToday(date) {
    const d = new Date(date);
    const now = new Date();

    return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
    );
}

/**
 * Get the date portion only (YYYY-MM-DD)
 * 
 * @param {Date|string} date - Date to format
 * @returns {string} - Date string "YYYY-MM-DD"
 */
function getDateOnly(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

/**
 * Get current timestamp in HRAPP format
 * 
 * @returns {string} - Current timestamp "YYYY-MM-DD HH:mm:ss"
 */
function getCurrentTimestamp() {
    return formatForHrapp(new Date());
}

/**
 * Calculate time difference in minutes
 * 
 * @param {Date|string} date1 - First date
 * @param {Date|string} date2 - Second date
 * @returns {number} - Difference in minutes
 */
function diffInMinutes(date1, date2) {
    const d1 = new Date(date1);
    const d2 = new Date(date2);
    const diffMs = Math.abs(d2 - d1);
    return Math.floor(diffMs / 60000);
}

/**
 * Check if timestamp has expired
 * 
 * @param {number} expiresAt - Unix timestamp in seconds
 * @param {number} bufferSeconds - Buffer time before actual expiry (default: 300 = 5 min)
 * @returns {boolean} - True if expired or about to expire
 */
function isExpired(expiresAt, bufferSeconds = 300) {
    const now = Math.floor(Date.now() / 1000);
    return now >= (expiresAt - bufferSeconds);
}

/**
 * Format date for Monday.com
 * Monday.com expects: "YYYY-MM-DD"
 * 
 * @param {Date|string} date - Date to format
 * @returns {string} - Formatted date "YYYY-MM-DD"
 */
function formatForMonday(date) {
    return getDateOnly(date);
}

module.exports = {
    formatForHrapp,
    parseAdmsDate,
    isFutureDate,
    isToday,
    getDateOnly,
    getCurrentTimestamp,
    diffInMinutes,
    isExpired,
    formatForMonday,
};
