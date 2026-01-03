import { PrivacyProcessor } from '../types';

/**
 * Privacy processing stub for v1 MVP.
 * 
 * This is a placeholder implementation that will be replaced
 * with actual privacy scrubbing logic in future versions.
 * 
 * All prompts and responses pass through this interface to
 * ensure the architecture is ready for privacy features.
 */
export class PrivacyStub implements PrivacyProcessor {
  /**
   * Process user prompt before sending to model
   * 
   * TODO: Implement privacy scrubbing:
   * - Remove PII (names, emails, phone numbers)
   * - Remove sensitive company data
   * - Apply user-defined privacy rules
   * - Log what was scrubbed (if user enables)
   */
  async processPrompt(prompt: string): Promise<string> {
    // MVP: Pass through unchanged
    // Future: Apply privacy scrubbing rules
    return prompt;
  }

  /**
   * Process model response before displaying to user
   * 
   * TODO: Implement privacy scrubbing for responses:
   * - Remove any leaked sensitive information
   * - Apply content filtering rules
   * - Log privacy violations (if user enables)
   */
  async processResponse(response: string): Promise<string> {
    // MVP: Pass through unchanged  
    // Future: Apply response privacy rules
    return response;
  }

  /**
   * Check if privacy mode is enabled
   * 
   * TODO: Implement user preference management
   */
  isPrivacyEnabled(): boolean {
    // MVP: Always return false (privacy disabled)
    // Future: Check user settings
    return false;
  }

  /**
   * Get privacy statistics and logs
   * 
   * TODO: Implement privacy analytics
   */
  getPrivacyStats(): {
    promptsProcessed: number;
    responsesProcessed: number;
    itemsScrubbed: number;
    lastActivity: Date | null;
  } {
    return {
      promptsProcessed: 0,
      responsesProcessed: 0,
      itemsScrubbed: 0,
      lastActivity: null
    };
  }
}
