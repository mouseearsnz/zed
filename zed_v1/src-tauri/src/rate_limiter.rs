use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Instant;

/// Simple token bucket rate limiter for API calls
pub struct RateLimiter {
    buckets: Mutex<HashMap<String, TokenBucket>>,
}

struct TokenBucket {
    tokens: f64,
    last_refill: Instant,
    capacity: f64,
    refill_rate: f64, // tokens per second
}

impl RateLimiter {
    pub fn new() -> Self {
        Self {
            buckets: Mutex::new(HashMap::new()),
        }
    }

    /// Check if a request is allowed for the given provider
    /// Returns true if allowed, false if rate limited
    pub fn check_rate_limit(&self, provider: &str) -> bool {
        let mut buckets = self.buckets.lock().unwrap();
        
        let bucket = buckets.entry(provider.to_string()).or_insert_with(|| {
            // Default limits per provider (requests per minute)
            let (capacity, refill_rate) = match provider {
                "openai" => (60.0, 1.0),      // 60 req/min
                "anthropic" => (50.0, 0.833), // 50 req/min
                "google" => (60.0, 1.0),      // 60 req/min
                "deepseek" => (60.0, 1.0),    // 60 req/min
                "openrouter" => (60.0, 1.0),  // 60 req/min (adjust per OpenRouter account tier)
                _ => (30.0, 0.5),             // 30 req/min default
            };
            
            TokenBucket {
                tokens: capacity,
                last_refill: Instant::now(),
                capacity,
                refill_rate,
            }
        });

        // Refill tokens based on elapsed time
        let now = Instant::now();
        let elapsed = now.duration_since(bucket.last_refill).as_secs_f64();
        bucket.tokens = (bucket.tokens + elapsed * bucket.refill_rate).min(bucket.capacity);
        bucket.last_refill = now;

        // Check if we have tokens available
        if bucket.tokens >= 1.0 {
            bucket.tokens -= 1.0;
            true
        } else {
            false
        }
    }

    /// Get time until next token is available (in seconds)
    pub fn time_until_available(&self, provider: &str) -> f64 {
        let buckets = self.buckets.lock().unwrap();
        
        if let Some(bucket) = buckets.get(provider) {
            if bucket.tokens < 1.0 {
                return (1.0 - bucket.tokens) / bucket.refill_rate;
            }
        }
        
        0.0
    }
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn test_rate_limit_allows_initial_requests() {
        let limiter = RateLimiter::new();
        assert!(limiter.check_rate_limit("openai"));
    }

    #[test]
    fn test_rate_limit_refills_over_time() {
        let limiter = RateLimiter::new();
        
        // Exhaust tokens
        for _ in 0..60 {
            limiter.check_rate_limit("openai");
        }
        
        // Should be rate limited
        assert!(!limiter.check_rate_limit("openai"));
        
        // Wait for refill (1 second = 1 token for openai)
        thread::sleep(Duration::from_millis(1100));
        
        // Should allow request now
        assert!(limiter.check_rate_limit("openai"));
    }

    #[test]
    fn test_different_providers_independent() {
        let limiter = RateLimiter::new();
        
        // Exhaust openai
        for _ in 0..60 {
            limiter.check_rate_limit("openai");
        }
        
        // Anthropic should still work
        assert!(limiter.check_rate_limit("anthropic"));
    }
}
