/*
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

'use strict';

/**
 * Flexible rule engine for template validation
 * Allows dynamic registration and execution of validation rules
 */
class ValidationRuleEngine {
    constructor() {
        this.rules = new Map();
        this.ruleGroups = new Map();
        this.executionHistory = [];
    }

    /**
     * Register a new validation rule
     * @param {string} ruleName - Unique name for the rule
     * @param {Function} ruleFunction - Function that performs validation
     * @param {Object} options - Rule options
     */
    registerRule(ruleName, ruleFunction, options = {}) {
        if (this.rules.has(ruleName)) {
            throw new Error(`Rule '${ruleName}' is already registered`);
        }

        this.rules.set(ruleName, {
            name: ruleName,
            execute: ruleFunction,
            priority: options.priority || 100,
            enabled: options.enabled !== false,
            description: options.description || '',
            tags: options.tags || [],
            async: options.async || false
        });
    }

    /**
     * Unregister a validation rule
     * @param {string} ruleName - Name of rule to remove
     */
    unregisterRule(ruleName) {
        return this.rules.delete(ruleName);
    }

    /**
     * Create a rule group for organized execution
     * @param {string} groupName - Name of the group
     * @param {Array<string>} ruleNames - Rules to include in group
     */
    createRuleGroup(groupName, ruleNames) {
        const validRules = ruleNames.filter(name => this.rules.has(name));

        if (validRules.length !== ruleNames.length) {
            const missing = ruleNames.filter(name => !this.rules.has(name));
            throw new Error(`Cannot create group. Missing rules: ${missing.join(', ')}`);
        }

        this.ruleGroups.set(groupName, validRules);
    }

    /**
     * Execute all registered rules
     * @param {*} target - Target object to validate
     * @param {Object} context - Additional context for validation
     * @returns {Promise<Object>} Validation results
     */
    async executeAll(target, context = {}) {
        const results = {
            passed: [],
            failed: [],
            skipped: [],
            errors: []
        };

        const sortedRules = this._getSortedRules();

        for (const rule of sortedRules) {
            if (!rule.enabled) {
                results.skipped.push({
                    rule: rule.name,
                    reason: 'Rule disabled'
                });
                continue;
            }

            try {
                const result = rule.async
                    ? await rule.execute(target, context)
                    : rule.execute(target, context);

                this._recordExecution(rule.name, result);

                if (result.valid) {
                    results.passed.push({
                        rule: rule.name,
                        message: result.message || 'Validation passed'
                    });
                } else {
                    results.failed.push({
                        rule: rule.name,
                        errors: result.errors || [result.message || 'Validation failed'],
                        warnings: result.warnings || []
                    });
                }
            } catch (error) {
                results.errors.push({
                    rule: rule.name,
                    error: error.message,
                    stack: error.stack
                });
            }
        }

        return results;
    }

    /**
     * Execute a specific rule group
     * @param {string} groupName - Name of the group to execute
     * @param {*} target - Target object to validate
     * @param {Object} context - Additional context
     * @returns {Promise<Object>} Validation results for the group
     */
    async executeGroup(groupName, target, context = {}) {
        if (!this.ruleGroups.has(groupName)) {
            throw new Error(`Rule group '${groupName}' not found`);
        }

        const ruleNames = this.ruleGroups.get(groupName);
        const results = {
            group: groupName,
            passed: [],
            failed: [],
            errors: []
        };

        for (const ruleName of ruleNames) {
            const rule = this.rules.get(ruleName);

            if (!rule.enabled) continue;

            try {
                const result = rule.async
                    ? await rule.execute(target, context)
                    : rule.execute(target, context);

                this._recordExecution(rule.name, result);

                if (result.valid) {
                    results.passed.push(ruleName);
                } else {
                    results.failed.push({
                        rule: ruleName,
                        errors: result.errors || [result.message]
                    });
                }
            } catch (error) {
                results.errors.push({
                    rule: ruleName,
                    error: error.message
                });
            }
        }

        return results;
    }

    /**
     * Execute a single rule by name
     * @param {string} ruleName - Name of the rule
     * @param {*} target - Target to validate
     * @param {Object} context - Additional context
     * @returns {Promise<Object>} Rule execution result
     */
    async executeRule(ruleName, target, context = {}) {
        const rule = this.rules.get(ruleName);

        if (!rule) {
            throw new Error(`Rule '${ruleName}' not found`);
        }

        if (!rule.enabled) {
            return {
                valid: false,
                message: 'Rule is disabled',
                skipped: true
            };
        }

        try {
            const result = rule.async
                ? await rule.execute(target, context)
                : rule.execute(target, context);

            this._recordExecution(rule.name, result);
            return result;
        } catch (error) {
            return {
                valid: false,
                errors: [error.message],
                exception: error
            };
        }
    }

    /**
     * Enable or disable a rule
     * @param {string} ruleName - Name of the rule
     * @param {boolean} enabled - Enable/disable state
     */
    setRuleEnabled(ruleName, enabled) {
        const rule = this.rules.get(ruleName);
        if (rule) {
            rule.enabled = enabled;
        }
    }

    /**
     * Get all registered rules
     * @returns {Array<Object>} List of rules with metadata
     */
    getRules() {
        return Array.from(this.rules.values()).map(rule => ({
            name: rule.name,
            enabled: rule.enabled,
            priority: rule.priority,
            description: rule.description,
            tags: rule.tags,
            async: rule.async
        }));
    }

    /**
     * Get rules filtered by tag
     * @param {string} tag - Tag to filter by
     * @returns {Array<Object>} Filtered rules
     */
    getRulesByTag(tag) {
        return this.getRules().filter(rule => rule.tags.includes(tag));
    }

    /**
     * Get execution history
     * @param {number} limit - Maximum number of entries to return
     * @returns {Array<Object>} Execution history
     */
    getExecutionHistory(limit = 100) {
        return this.executionHistory.slice(-limit);
    }

    /**
     * Clear execution history
     */
    clearHistory() {
        this.executionHistory = [];
    }

    /**
     * Get rules sorted by priority
     * @private
     */
    _getSortedRules() {
        return Array.from(this.rules.values()).sort((a, b) => a.priority - b.priority);
    }

    /**
     * Record rule execution
     * @private
     */
    _recordExecution(ruleName, result) {
        this.executionHistory.push({
            rule: ruleName,
            timestamp: new Date().toISOString(),
            valid: result.valid,
            hasErrors: Boolean(result.errors && result.errors.length > 0),
            hasWarnings: Boolean(result.warnings && result.warnings.length > 0)
        });
    }

    /**
     * Export rules configuration
     * @returns {Object} Serializable rules configuration
     */
    exportConfiguration() {
        const config = {
            rules: {},
            groups: {}
        };

        for (const [name, rule] of this.rules) {
            config.rules[name] = {
                name: rule.name,
                priority: rule.priority,
                enabled: rule.enabled,
                description: rule.description,
                tags: rule.tags,
                async: rule.async
            };
        }

        for (const [groupName, ruleNames] of this.ruleGroups) {
            config.groups[groupName] = ruleNames;
        }

        return config;
    }

    /**
     * Import rules configuration
     * Note: This only imports metadata, actual rule functions must be registered separately
     * @param {Object} config - Configuration to import
     */
    importConfiguration(config) {
        if (config.groups) {
            for (const [groupName, ruleNames] of Object.entries(config.groups)) {
                try {
                    this.createRuleGroup(groupName, ruleNames);
                } catch (error) {
                    console.warn(`Could not import group ${groupName}: ${error.message}`);
                }
            }
        }

        if (config.rules) {
            for (const [ruleName, metadata] of Object.entries(config.rules)) {
                const rule = this.rules.get(ruleName);
                if (rule) {
                    rule.enabled = metadata.enabled;
                    rule.priority = metadata.priority;
                    rule.description = metadata.description;
                    rule.tags = metadata.tags;
                }
            }
        }
    }
}

module.exports = ValidationRuleEngine;
