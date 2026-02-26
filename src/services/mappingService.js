/**
 * Employee Mapping Service
 * 
 * Manages the mapping between ADMS employee IDs (from fingerprint devices)
 * and HRAPP biometric integration IDs.
 * 
 * Features:
 * - In-memory caching for fast lookups
 * - Automatic sync from Monday.com
 * - Sync with HRAPP biometric IDs
 */

const mondayService = require('./mondayService');
const hrappService = require('./hrappService');
const logger = require('../utils/logger');

// In-memory cache for mappings
let mappingsCache = new Map();
let lastSyncTime = null;
const CACHE_TTL_MINUTES = 15;

/**
 * Load mappings from Monday.com into memory cache
 * 
 * @returns {Promise<number>} - Number of mappings loaded
 */
async function loadMappings() {
    try {
        const mappings = await mondayService.getAllEmployeeMappings();

        mappingsCache.clear();

        for (const mapping of mappings) {
            if (mapping.admsEmployeeId && mapping.hrappEmployeeId) {
                mappingsCache.set(mapping.admsEmployeeId, {
                    hrappEmployeeId: mapping.hrappEmployeeId,
                    employeeName: mapping.employeeName,
                    machineId: mapping.machineId,
                });
            }
        }

        lastSyncTime = new Date();
        logger.info(`Loaded ${mappingsCache.size} employee mappings into cache`);

        return mappingsCache.size;
    } catch (error) {
        logger.error('Failed to load employee mappings', { error: error.message });
        throw error;
    }
}

/**
 * Check if cache is stale and needs refresh
 */
function isCacheStale() {
    if (!lastSyncTime) return true;

    const now = new Date();
    const diffMinutes = (now - lastSyncTime) / 60000;
    return diffMinutes >= CACHE_TTL_MINUTES;
}

/**
 * Get HRAPP employee ID for an ADMS employee ID
 * 
 * @param {string} admsEmployeeId - ADMS employee ID
 * @returns {Promise<Object|null>} - Mapping data or null if not found
 */
async function getMapping(admsEmployeeId) {
    // Refresh cache if stale
    if (isCacheStale()) {
        await loadMappings();
    }

    // Look up in cache
    const mapping = mappingsCache.get(admsEmployeeId);

    if (mapping) {
        return mapping;
    }

    // Not in cache - try direct lookup from Monday.com
    // (in case it was added after last cache refresh)
    const directMapping = await mondayService.getEmployeeMapping(admsEmployeeId);

    if (directMapping) {
        // Add to cache
        mappingsCache.set(admsEmployeeId, {
            hrappEmployeeId: directMapping.hrappEmployeeId,
            employeeName: directMapping.employeeName,
            machineId: directMapping.machineId,
        });

        return mappingsCache.get(admsEmployeeId);
    }

    return null;
}

/**
 * Map multiple ADMS records to HRAPP employee IDs
 * 
 * @param {Array} records - Array of normalized ADMS records
 * @returns {Object} - { mapped: Array, unmapped: Array }
 */
async function mapRecords(records) {
    // Ensure cache is fresh
    if (isCacheStale()) {
        await loadMappings();
    }

    const mapped = [];
    const unmapped = [];

    for (const record of records) {
        const mapping = await getMapping(record.admsEmployeeId);

        if (mapping) {
            mapped.push({
                ...record,
                hrappEmployeeId: mapping.hrappEmployeeId,
                employeeName: mapping.employeeName,
            });
        } else {
            unmapped.push(record);
            logger.attendance.unmapped(record.admsEmployeeId);
        }
    }

    return { mapped, unmapped };
}

/**
 * Sync employee mappings from HRAPP biometric IDs
 * 
 * Fetches the list of biometric IDs from HRAPP and logs any
 * that don't have a mapping in Monday.com.
 * 
 * @returns {Promise<Object>} - Sync results
 */
async function syncFromHrapp() {
    try {
        const hrappIds = await hrappService.getBiometricIds();

        logger.info(`Retrieved ${hrappIds.length} biometric IDs from HRAPP`);

        // Get current mappings
        await loadMappings();

        // Find unmapped HRAPP IDs
        const mappedHrappIds = new Set(
            Array.from(mappingsCache.values()).map(m => m.hrappEmployeeId)
        );

        const unmappedHrappIds = hrappIds.filter(id => !mappedHrappIds.has(id));

        if (unmappedHrappIds.length > 0) {
            logger.warn(`${unmappedHrappIds.length} HRAPP IDs have no ADMS mapping`, {
                unmappedHrappIds,
            });
        }

        return {
            totalHrappIds: hrappIds.length,
            mappedCount: mappedHrappIds.size,
            unmappedHrappIds,
        };
    } catch (error) {
        logger.error('Failed to sync from HRAPP', { error: error.message });
        throw error;
    }
}

/**
 * Create a new mapping
 * 
 * @param {Object} mappingData - Mapping data
 * @returns {Promise<Object>} - Created mapping
 */
async function createMapping(mappingData) {
    const result = await mondayService.upsertEmployeeMapping(mappingData);

    // Update cache
    mappingsCache.set(mappingData.admsEmployeeId, {
        hrappEmployeeId: mappingData.hrappEmployeeId,
        employeeName: mappingData.employeeName,
        machineId: mappingData.machineId,
    });

    return result;
}

/**
 * Get all cached mappings
 * 
 * @returns {Array} - Array of mappings
 */
function getAllMappings() {
    return Array.from(mappingsCache.entries()).map(([admsId, data]) => ({
        admsEmployeeId: admsId,
        ...data,
    }));
}

/**
 * Get cache statistics
 */
function getCacheStats() {
    return {
        size: mappingsCache.size,
        lastSyncTime,
        isStale: isCacheStale(),
        ttlMinutes: CACHE_TTL_MINUTES,
    };
}

/**
 * Force cache refresh
 */
async function refreshCache() {
    return loadMappings();
}

module.exports = {
    loadMappings,
    getMapping,
    mapRecords,
    syncFromHrapp,
    createMapping,
    getAllMappings,
    getCacheStats,
    refreshCache,
};
