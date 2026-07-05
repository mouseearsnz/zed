/**
 * Logger Utility with Levels, Namespaces, and LocalStorage Controls
 * 
 * Usage:
 * import { logger } from '../utils/logger';
 * 
 * // Basic logging
 * logger.info('user', 'User logged in', { userId: 123 });
 * logger.error('api', 'Request failed', { error: 'Network error' });
 * 
 * // Enable debug namespaces via localStorage:
 * localStorage.setItem('debug', 'model:init,api:openai,*:error')
 * 
 * // Available namespaces:
 * - model:init (model initialization)
 * - model:fetch (model fetching)
 * - api:openai (OpenAI API calls)
 * - api:anthropic (Anthropic API calls) 
 * - api:google (Google API calls)
 * - storage:project (project storage)
 * - ui:render (UI rendering summaries)
 * - * (wildcard for all)
 * 
 * // Levels: error, warn, info, debug
 */

export type LogLevel = 'error' | 'warn' | 'info' | 'debug';
export type LogNamespace = 'model:init' | 'model:fetch' | 'api:openai' | 'api:anthropic' | 'api:google' | 'api:deepseek' | 'api:openrouter' | 'storage:project' | 'ui:render' | '*';

interface LogEntry {
  level: LogLevel;
  namespace: LogNamespace;
  message: string;
  data?: any;
  timestamp: number;
}

interface LoggerConfig {
  enabled: boolean;
  namespaces: Set<string>;
  levels: Set<LogLevel>;
}

class Logger {
  private config: LoggerConfig;
  private levelPriority: Record<LogLevel, number> = {
    error: 0,
    warn: 1,
    info: 2,
    debug: 3,
  };

  constructor() {
    this.config = this.loadConfig();
  }

  private loadConfig(): LoggerConfig {
    // Default: only errors enabled
    const config: LoggerConfig = {
      enabled: false,
      namespaces: new Set(['*']),
      levels: new Set(['error']),
    };

    try {
      const debugFlag = localStorage.getItem('debug');
      if (debugFlag) {
        config.enabled = true;
        
        // Parse debug flag like "model:init,api:openai,*:error"
        const rules = debugFlag.split(',').map(rule => rule.trim());
        
        rules.forEach(rule => {
          const [namespace, level] = rule.split(':');
          
          if (namespace === '*') {
            if (level) {
              // Set default level for all namespaces
              config.levels.clear();
              config.levels.add(level as LogLevel);
            } else {
              // Enable all namespaces at debug level
              config.namespaces = new Set(['*']);
              config.levels = new Set(['error', 'warn', 'info', 'debug']);
            }
          } else {
            config.namespaces.add(namespace);
            if (level) {
              config.levels.add(level as LogLevel);
            }
          }
        });
      }
    } catch (error) {
      // If localStorage fails, use defaults
      console.warn('Failed to load logger config from localStorage:', error);
    }

    return config;
  }

  private shouldLog(namespace: LogNamespace, level: LogLevel): boolean {
    if (!this.config.enabled) return false;
    
    // Check if namespace is enabled
    const namespaceEnabled = this.config.namespaces.has('*') || 
                           this.config.namespaces.has(namespace) ||
                           Array.from(this.config.namespaces).some(ns => ns.startsWith(namespace.split(':')[0] + ':*'));
    
    if (!namespaceEnabled) return false;
    
    // Check if level is enabled
    const minLevel = Array.from(this.config.levels)
      .sort((a, b) => this.levelPriority[b] - this.levelPriority[a])[0];
    
    return this.levelPriority[level] <= this.levelPriority[minLevel];
  }

  private formatMessage(entry: LogEntry): string {
    const timestamp = new Date(entry.timestamp).toISOString().substring(11, 19);
    const namespace = entry.namespace.padEnd(15);
    const level = entry.level.toUpperCase().padEnd(5);
    
    let message = `[${timestamp}] ${namespace} ${level} ${entry.message}`;
    
    if (entry.data) {
      if (typeof entry.data === 'object') {
        message += ' ' + JSON.stringify(entry.data, null, 2);
      } else {
        message += ' ' + entry.data;
      }
    }
    
    return message;
  }

  private log(level: LogLevel, namespace: LogNamespace, message: string, data?: any): void {
    if (!this.shouldLog(namespace, level)) return;
    
    const entry: LogEntry = {
      level,
      namespace,
      message,
      data,
      timestamp: Date.now(),
    };

    const formattedMessage = this.formatMessage(entry);
    
    // Use appropriate console method based on level
    switch (level) {
      case 'error':
        console.error(formattedMessage);
        break;
      case 'warn':
        console.warn(formattedMessage);
        break;
      case 'info':
        console.info(formattedMessage);
        break;
      case 'debug':
        console.log(formattedMessage);
        break;
    }
  }

  // Public API
  error(namespace: LogNamespace, message: string, data?: any): void {
    this.log('error', namespace, message, data);
  }

  warn(namespace: LogNamespace, message: string, data?: any): void {
    this.log('warn', namespace, message, data);
  }

  info(namespace: LogNamespace, message: string, data?: any): void {
    this.log('info', namespace, message, data);
  }

  debug(namespace: LogNamespace, message: string, data?: any): void {
    this.log('debug', namespace, message, data);
  }

  // Convenience methods for common patterns
  renderSummary(component: string, itemCount: number, lastId?: string): void {
    this.info('ui:render', `${component} rendered`, { 
      itemCount, 
      lastId: lastId?.substring(0, 8) + '...' 
    });
  }

  apiCall(provider: string, endpoint: string, method: string, status?: number): void {
    const namespace = `api:${provider}` as LogNamespace;
    if (status) {
      this.info(namespace, `${method} ${endpoint} → ${status}`, { provider, endpoint, method, status });
    } else {
      this.debug(namespace, `${method} ${endpoint}`, { provider, endpoint, method });
    }
  }

  // Utility to reload config (useful for testing)
  reloadConfig(): void {
    this.config = this.loadConfig();
  }
}

// Export singleton instance
export const logger = new Logger();

// Export types for use in other files
export type { LoggerConfig };
