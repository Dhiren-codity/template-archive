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

const { MetadataException } = require('../exceptions');

/**
 * Advanced template validator for Cicero templates
 * Provides comprehensive validation for template structure, metadata, and content
 */
class TemplateValidator {
    /**
     * Create a new TemplateValidator
     * @param {Object} options - Validation options
     * @param {boolean} options.strict - Enable strict validation mode
     * @param {Array<string>} options.allowedLanguages - List of allowed template languages
     * @param {Object} options.customRules - Custom validation rules
     */
    constructor(options = {}) {
        this.strict = options.strict || false;
        this.allowedLanguages = options.allowedLanguages || ['en', 'es', 'fr', 'de'];
        this.customRules = options.customRules || {};
        this.validationErrors = [];
        this.validationWarnings = [];
    }

    /**
     * Validate template metadata structure
     * @param {Object} metadata - Template metadata object
     * @returns {Object} Validation result with errors and warnings
     */
    validateMetadata(metadata) {
        this.validationErrors = [];
        this.validationWarnings = [];

        if (!metadata) {
            this.validationErrors.push('Metadata is required');
            return this._buildValidationResult();
        }

        // Validate required fields
        this._validateRequiredFields(metadata);

        // Validate version format
        this._validateVersion(metadata.version);

        // Validate namespace
        this._validateNamespace(metadata.namespace);

        // Validate language
        this._validateLanguage(metadata.language);

        return this._buildValidationResult();
    }

    /**
     * Validate template content
     * @param {string} content - Template content
     * @param {Object} metadata - Template metadata
     * @returns {Object} Validation result
     */
    validateContent(content, metadata) {
        this.validationErrors = [];
        this.validationWarnings = [];

        if (!content || content.trim() === '') {
            this.validationErrors.push('Template content cannot be empty');
            return this._buildValidationResult();
        }

        // Check for dangerous patterns
        this._checkDangerousPatterns(content);

        // Validate variable syntax
        this._validateVariableSyntax(content);

        // Cross-check with metadata
        if (metadata) {
            this._crossValidateWithMetadata(content, metadata);
        }

        return this._buildValidationResult();
    }

    /**
     * Validate complete template package
     * @param {Object} templatePackage - Complete template package
     * @returns {Object} Comprehensive validation result
     */
    validateTemplatePackage(templatePackage) {
        const results = {
            metadata: null,
            content: null,
            logic: null,
            models: null,
            overall: { valid: true, errors: [], warnings: [] }
        };

        // Validate metadata
        if (templatePackage.metadata) {
            results.metadata = this.validateMetadata(templatePackage.metadata);
            if (!results.metadata.valid) {
                results.overall.valid = false;
                results.overall.errors.push(...results.metadata.errors);
            }
        }

        // Validate content
        if (templatePackage.content) {
            results.content = this.validateContent(
                templatePackage.content,
                templatePackage.metadata
            );
            if (!results.content.valid) {
                results.overall.valid = false;
                results.overall.errors.push(...results.content.errors);
            }
        }

        // Validate logic files
        if (templatePackage.logic) {
            results.logic = this._validateLogic(templatePackage.logic);
            if (!results.logic.valid) {
                results.overall.valid = false;
                results.overall.errors.push(...results.logic.errors);
            }
        }

        return results;
    }

    /**
     * Validate required metadata fields
     * @private
     */
    _validateRequiredFields(metadata) {
        const requiredFields = ['name', 'version', 'namespace'];

        for (const field of requiredFields) {
            if (!metadata[field]) {
                this.validationErrors.push(`Required field '${field}' is missing`);
            }
        }

        if (this.strict) {
            const strictFields = ['description', 'author', 'license'];
            for (const field of strictFields) {
                if (!metadata[field]) {
                    this.validationWarnings.push(`Recommended field '${field}' is missing`);
                }
            }
        }
    }

    /**
     * Validate semantic version format
     * @private
     */
    _validateVersion(version) {
        if (!version) return;

        const semverRegex = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
        if (!semverRegex.test(version)) {
            this.validationErrors.push(
                `Invalid version format '${version}'. Must follow semantic versioning (e.g., 1.0.0)`
            );
        }
    }

    /**
     * Validate namespace format
     * @private
     */
    _validateNamespace(namespace) {
        if (!namespace) return;

        const namespaceRegex = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
        if (!namespaceRegex.test(namespace)) {
            this.validationErrors.push(
                `Invalid namespace format '${namespace}'. Must use lowercase with dots (e.g., org.accordproject.template)`
            );
        }
    }

    /**
     * Validate language code
     * @private
     */
    _validateLanguage(language) {
        if (!language) {
            if (this.strict) {
                this.validationWarnings.push('Language not specified, defaulting to English');
            }
            return;
        }

        if (!this.allowedLanguages.includes(language)) {
            this.validationWarnings.push(
                `Language '${language}' is not in the allowed list: ${this.allowedLanguages.join(', ')}`
            );
        }
    }

    /**
     * Check for dangerous patterns in template content
     * @private
     */
    _checkDangerousPatterns(content) {
        const dangerousPatterns = [
            { pattern: /<script>/gi, message: 'Script tags found in template content' },
            { pattern: /eval\(/gi, message: 'eval() usage detected' },
            { pattern: /Function\(/gi, message: 'Function constructor detected' },
            { pattern: /require\(/gi, message: 'require() calls detected in template' }
        ];

        for (const { pattern, message } of dangerousPatterns) {
            if (pattern.test(content)) {
                this.validationErrors.push(message);
            }
        }
    }

    /**
     * Validate variable syntax in template
     * @private
     */
    _validateVariableSyntax(content) {
        // Check for unmatched braces
        const openBraces = (content.match(/\{\{/g) || []).length;
        const closeBraces = (content.match(/\}\}/g) || []).length;

        if (openBraces !== closeBraces) {
            this.validationErrors.push(
                `Unmatched template braces: ${openBraces} opening, ${closeBraces} closing`
            );
        }

        // Check for empty variables
        const emptyVariables = content.match(/\{\{\s*\}\}/g);
        if (emptyVariables && emptyVariables.length > 0) {
            this.validationWarnings.push(
                `Found ${emptyVariables.length} empty variable placeholder(s)`
            );
        }
    }

    /**
     * Cross-validate content with metadata
     * @private
     */
    _crossValidateWithMetadata(content, metadata) {
        // Extract variables from content
        const variableRegex = /\{\{([^}]+)\}\}/g;
        const contentVariables = new Set();
        let match;

        while ((match = variableRegex.exec(content)) !== null) {
            contentVariables.add(match[1].trim());
        }

        // Check if metadata defines expected variables
        if (metadata.variables) {
            const metadataVariables = new Set(Object.keys(metadata.variables));

            // Check for undefined variables in content
            for (const variable of contentVariables) {
                if (!metadataVariables.has(variable)) {
                    this.validationWarnings.push(
                        `Variable '${variable}' used in content but not defined in metadata`
                    );
                }
            }

            // Check for unused variables in metadata
            for (const variable of metadataVariables) {
                if (!contentVariables.has(variable)) {
                    this.validationWarnings.push(
                        `Variable '${variable}' defined in metadata but not used in content`
                    );
                }
            }
        }
    }

    /**
     * Validate template logic files
     * @private
     */
    _validateLogic(logic) {
        const errors = [];
        const warnings = [];

        if (!Array.isArray(logic) && typeof logic !== 'object') {
            errors.push('Logic must be an array or object');
            return { valid: false, errors, warnings };
        }

        const logicFiles = Array.isArray(logic) ? logic : Object.values(logic);

        for (const file of logicFiles) {
            if (!file.name || !file.content) {
                errors.push('Logic file must have name and content');
                continue;
            }

            // Basic syntax check for JavaScript/Ergo
            if (file.name.endsWith('.js')) {
                this._validateJavaScriptLogic(file.content, errors, warnings);
            } else if (file.name.endsWith('.ergo')) {
                this._validateErgoLogic(file.content, errors, warnings);
            }
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings
        };
    }

    /**
     * Validate JavaScript logic syntax
     * @private
     */
    _validateJavaScriptLogic(content, errors, warnings) {
        try {
            // Basic check for common issues
            if (content.includes('var ')) {
                warnings.push('Use of "var" detected, consider using "const" or "let"');
            }

            const braceBalance = this._checkBraceBalance(content);
            if (braceBalance !== 0) {
                errors.push('Unbalanced braces in JavaScript logic');
            }
        } catch (error) {
            errors.push(`JavaScript validation error: ${error.message}`);
        }
    }

    /**
     * Validate Ergo logic syntax
     * @private
     */
    _validateErgoLogic(content, errors, warnings) {
        if (!content.includes('contract ')) {
            warnings.push('Ergo file should contain a contract definition');
        }

        if (!content.includes('clause ')) {
            warnings.push('Ergo file should contain at least one clause');
        }
    }

    /**
     * Check brace balance in code
     * @private
     */
    _checkBraceBalance(code) {
        let balance = 0;
        for (const char of code) {
            if (char === '{') balance++;
            if (char === '}') balance--;
        }
        return balance;
    }

    /**
     * Build validation result object
     * @private
     */
    _buildValidationResult() {
        return {
            valid: this.validationErrors.length === 0,
            errors: [...this.validationErrors],
            warnings: [...this.validationWarnings]
        };
    }

    /**
     * Reset validation state
     */
    reset() {
        this.validationErrors = [];
        this.validationWarnings = [];
    }

    /**
     * Get validation summary
     * @returns {Object} Summary of validation state
     */
    getSummary() {
        return {
            totalErrors: this.validationErrors.length,
            totalWarnings: this.validationWarnings.length,
            errors: this.validationErrors,
            warnings: this.validationWarnings
        };
    }
}

module.exports = TemplateValidator;
