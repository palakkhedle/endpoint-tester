import type { EndpointStatus } from "./types";

export interface ClassificationResult {
  status: EndpointStatus;
  summary: string;
  shouldRetry: boolean;
}

export class ResponseClassifier {
  classify(
    statusCode: number | null,
    responseData: any,
    error: any
  ): ClassificationResult {
    if (statusCode === null) {
      return {
        status: "error",
        summary: `Request failed: ${error?.message || "Unknown error"}`,
        shouldRetry: false,
      };
    }

    if (statusCode >= 200 && statusCode < 300) {
      return {
        status: "valid",
        summary: `Successfully executed with status ${statusCode}. Endpoint is valid and accessible.`,
        shouldRetry: false,
      };
    }

    if (statusCode === 404) {
      return {
        status: "invalid_endpoint",
        summary: `Endpoint not found (404). This endpoint does not exist in the API.`,
        shouldRetry: false,
      };
    }

    if (statusCode === 405) {
      return {
        status: "invalid_endpoint",
        summary: `Method not allowed (405). This endpoint does not support the specified HTTP method.`,
        shouldRetry: false,
      };
    }

    if (statusCode === 403) {
      const errorMessage = this.extractErrorMessage(responseData);
      if (this.isScopeIssue(errorMessage)) {
        return {
          status: "insufficient_scopes",
          summary: `Access forbidden (403). The connected account lacks required permissions or scopes.`,
          shouldRetry: false,
        };
      }
      return {
        status: "insufficient_scopes",
        summary: `Access forbidden (403). Insufficient permissions to access this endpoint.`,
        shouldRetry: false,
      };
    }

    if (statusCode === 401) {
      return {
        status: "insufficient_scopes",
        summary: `Unauthorized (401). Authentication failed or token is invalid.`,
        shouldRetry: false,
      };
    }

    if (statusCode === 400) {
      const errorMessage = this.extractErrorMessage(responseData);
      if (this.isParameterError(errorMessage)) {
        return {
          status: "error",
          summary: `Bad request (400). Request parameters may be invalid: ${errorMessage}`,
          shouldRetry: true,
        };
      }
      return {
        status: "error",
        summary: `Bad request (400). The request was malformed or contains invalid parameters.`,
        shouldRetry: true,
      };
    }

    if (statusCode >= 500) {
      return {
        status: "error",
        summary: `Server error (${statusCode}). The API server encountered an error.`,
        shouldRetry: false,
      };
    }

    return {
      status: "error",
      summary: `Unexpected status code ${statusCode}. Unable to determine endpoint validity.`,
      shouldRetry: false,
    };
  }

  private extractErrorMessage(responseData: any): string {
    if (!responseData) return "";

    if (typeof responseData === "string") return responseData;

    if (responseData.error) {
      if (typeof responseData.error === "string") return responseData.error;
      if (responseData.error.message) return responseData.error.message;
    }

    if (responseData.message) return responseData.message;

    return JSON.stringify(responseData);
  }

  private isScopeIssue(errorMessage: string): boolean {
    const scopeKeywords = [
      "scope",
      "permission",
      "forbidden",
      "access denied",
      "insufficient",
      "authorized",
    ];
    const messageLower = errorMessage.toLowerCase();
    return scopeKeywords.some((keyword) => messageLower.includes(keyword));
  }

  private isParameterError(errorMessage: string): boolean {
    const paramKeywords = [
      "required",
      "missing",
      "invalid",
      "parameter",
      "field",
      "must be",
    ];
    const messageLower = errorMessage.toLowerCase();
    return paramKeywords.some((keyword) => messageLower.includes(keyword));
  }
}
