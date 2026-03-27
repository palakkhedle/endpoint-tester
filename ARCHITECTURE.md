# Architecture

## Design Overview

The agent uses a **modular orchestrator pattern** with specialized components for different aspects of endpoint validation. The high-level flow is:

1. **Dependency Analysis** - Build a dependency graph identifying which endpoints need data from others
2. **Scope Detection** - Fetch available OAuth scopes from the connected account
3. **Parallel Execution** - Execute independent endpoints concurrently for speed
4. **Sequential Execution** - Execute dependent endpoints in topological order
5. **Classification & Reporting** - Analyze responses and generate structured reports

### Core Components

- **DependencyResolver** - Analyzes endpoint definitions to build a dependency graph
- **RequestBuilder** - Constructs valid API requests from parameter definitions
- **ResponseClassifier** - Analyzes HTTP responses to determine endpoint status
- **DataStore** - Caches successful responses and extracts IDs for dependent endpoints
- **ScopeDetector** - Fetches and caches available OAuth scopes
- **EndpointExecutor** - Orchestrates request execution with retry logic (one isolated executor instance per endpoint)

### Endpoint Isolation

Each endpoint is tested in isolation with its own execution context. The `EndpointExecutor` creates a clean execution environment for every endpoint, ensuring that failures in one endpoint don't affect others. Independent endpoints run in parallel (with a concurrency limit of 10 to avoid rate limiting), while dependent endpoints execute sequentially in topological order.

## Dependency Resolution

The agent handles dependencies through a three-phase approach:

### Phase 1: Dependency Detection

The `DependencyResolver` identifies dependencies by:
- Detecting path parameters (e.g., `{messageId}`, `{eventId}`)
- Extracting resource types from parameter names (removing "Id" suffix)
- Finding potential provider endpoints that:
  - Are GET requests without path parameters (list endpoints)
  - Share the same resource family (common path segments)
  - Have descriptions containing "list" or "get all"

### Phase 2: Execution Ordering

The resolver builds a topological sort of endpoints:
- Endpoints without dependencies execute first (in parallel)
- Endpoints with dependencies execute after their providers
- This ensures data is available when needed

### Phase 3: Dynamic ID Resolution

When executing an endpoint with path parameters:
1. Check the `DataStore` for previously extracted IDs
2. Search for IDs matching the resource type (e.g., "message" for "messageId")
3. Fall back to any available ID from successful responses
4. If no ID is found, classify as error with clear explanation

**Example**: `GET /messages/{messageId}` depends on `GET /messages`
- First execute `GET /messages` → extract message IDs from response
- Then execute `GET /messages/{messageId}` using extracted ID

## Avoiding False Negatives

False negatives (valid endpoints classified as errors) are the biggest risk. The agent minimizes this through:

### 1. Intelligent Request Construction

The `RequestBuilder` generates sensible defaults:
- **Query parameters**: Only includes required params + safe optional params (maxResults, limit)
- **Request bodies**: Constructs minimal valid payloads based on field types
- **Special handling**: Recognizes common patterns (timestamps, base64 emails, event times)

### 2. Multi-Attempt Retry Strategy

For each endpoint, the agent tries up to 3 variations:
- **Attempt 1**: Full request with all required params and safe optional params
- **Attempt 2**: Remove optional params that might cause issues (maxResults, limit)
- **Attempt 3**: Minimal request with only required parameters

This handles cases where optional parameters cause unexpected errors.

### 3. Smart Error Classification

The `ResponseClassifier` distinguishes between:
- **Endpoint doesn't exist** (404, 405) → `invalid_endpoint`
- **Permission issues** (403, 401) → `insufficient_scopes`
- **Bad request** (400) → Retry with different params before classifying as `error`
- **Server errors** (5xx) → `error` (not the endpoint's fault)

### 4. Conservative Classification

When uncertain, the agent:
- Retries before giving up
- Provides detailed error messages explaining why classification was chosen
- Stores successful responses to help dependent endpoints

## Classification Logic

The agent classifies endpoints based on HTTP status codes and response analysis:

| Status Code | Classification | Reasoning |
|-------------|----------------|-----------|
| 2xx | `valid` | Successful response - endpoint works |
| 404 | `invalid_endpoint` | Endpoint doesn't exist in the API |
| 405 | `invalid_endpoint` | HTTP method not supported |
| 403 | `insufficient_scopes` | Permission denied - scope issue |
| 401 | `insufficient_scopes` | Authentication failed |
| 400 | `error` (with retry) | Bad request - may be our fault |
| 5xx | `error` | Server error - not endpoint's fault |

### Scope-Specific Logic

The agent fetches available scopes from the connected account and includes them in reports. For 403 errors, it checks if the error message contains scope-related keywords ("permission", "forbidden", "scope") to confidently classify as `insufficient_scopes`.

### Retry Logic

400 errors trigger retries because they might indicate:
- Optional parameters causing issues
- Incorrect default values
- Missing required fields we didn't detect

Only after 3 attempts does the agent classify as `error`.

## Tradeoffs

### What I Prioritized

1. **Generalizability** - No hardcoded app-specific logic. Works for any API.
2. **Dependency resolution** - Automatic detection and handling of inter-endpoint dependencies
3. **False negative prevention** - Multiple retry strategies to avoid misclassifying valid endpoints
4. **Parallel execution** - Independent endpoints run concurrently for speed

### What I Sacrificed

1. **Deep AI reasoning** - Used rule-based classification for reliability and determinism, with LLM integration reserved as a fallback for ambiguous edge cases (not needed in current implementation)
2. **Complex body construction** - For nested objects, uses simplified defaults rather than deep analysis
3. **Scope validation** - Doesn't pre-check if required scopes are available before attempting requests
4. **Response validation** - Doesn't validate response schemas, only checks status codes

### What I'd Improve With More Time

1. **Smarter body construction** - Use LLM to analyze parameter descriptions and construct more realistic payloads
2. **Learning from failures** - Track which parameter combinations fail and avoid them in future attempts
3. **Scope pre-validation** - Skip endpoints where required scopes are clearly missing
4. **Response schema validation** - Verify response structure matches expected format
5. **Caching strategy** - Cache results across runs to speed up repeated testing
6. **Better ID extraction** - More sophisticated pattern matching for extracting IDs from various response formats
7. **Parallel dependent execution** - Execute endpoints with the same dependencies in parallel

## Architecture Pattern: Modular Orchestrator

### Why This Pattern?

I chose a **modular orchestrator** pattern rather than:
- **Single monolithic agent** - Would be harder to test and maintain
- **Fully autonomous multi-agent** - Would have coordination overhead
- **Sequential loop** - Would be too slow

### Pros

✅ **Separation of concerns** - Each module has a single responsibility
✅ **Testability** - Components can be tested independently
✅ **Extensibility** - Easy to add new classification rules or request strategies
✅ **Performance** - Parallel execution where possible
✅ **Maintainability** - Clear boundaries between components

### Cons

❌ **Complexity** - More files and abstractions than a simple loop
❌ **Coordination overhead** - Orchestrator must manage component interactions
❌ **Shared state** - DataStore must be passed between components

### Component Responsibilities

- **Orchestrator (agent.ts)** - Coordinates execution flow, manages parallelism
- **DependencyResolver** - Graph analysis and execution ordering
- **RequestBuilder** - Request construction logic
- **ResponseClassifier** - Status code interpretation
- **DataStore** - Response caching and ID extraction
- **ScopeDetector** - OAuth scope management
- **EndpointExecutor** - Request execution with retry logic

This pattern scales well to thousands of endpoints across hundreds of apps because:
1. Dependency resolution is O(n) where n = number of endpoints
2. Independent endpoints execute in parallel
3. No app-specific hardcoding required
4. Clear extension points for adding new strategies

## Key Design Decisions

### 1. Topological Execution Order

Rather than executing endpoints in the order provided, the agent:
- Builds a dependency graph
- Executes in topological order
- Parallelizes independent endpoints

This ensures dependencies are always satisfied and maximizes throughput.

### 2. Optimistic Execution

The agent attempts to execute every endpoint, even if:
- Required scopes might be missing
- Path parameters might not be resolvable

This catches edge cases where our analysis is wrong and the endpoint actually works.

### 3. Concurrency Control

Independent endpoints execute in parallel with a maximum concurrency limit of 10 simultaneous requests. This balances:
- **Speed** - Parallel execution significantly reduces total runtime
- **Rate limiting** - Prevents overwhelming the API with too many concurrent requests
- **Resource usage** - Limits memory and network connection overhead

Dependent endpoints execute sequentially to ensure data dependencies are satisfied.

### 4. Response Sanitization

All response bodies are:
- Truncated to reasonable size (1000 chars)
- Sensitive data could be redacted (though not implemented)
- Nested objects limited to 10 fields

This prevents report.json from becoming too large.

### 5. Fail-Fast for Invalid Endpoints

404 and 405 responses don't trigger retries because:
- These definitively indicate the endpoint doesn't exist
- Retrying wastes time and API quota
- No parameter variation will make them succeed

## Conclusion

This architecture prioritizes **correctness over speed** and **generalizability over optimization**. It's designed to work reliably across any API without hardcoding, while minimizing false negatives through intelligent retry strategies and conservative classification logic.
