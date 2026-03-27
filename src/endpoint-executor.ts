import type { Composio } from "@composio/core";
import type { EndpointDefinition, EndpointReport } from "./types";
import { RequestBuilder } from "./request-builder";
import { ResponseClassifier } from "./classifier";
import { DataStore } from "./data-store";
import { ScopeDetector } from "./scope-detector";

export class EndpointExecutor {
  private requestBuilder: RequestBuilder;
  private classifier: ResponseClassifier;
  private dataStore: DataStore;
  private scopeDetector: ScopeDetector;

  constructor(dataStore: DataStore, scopeDetector: ScopeDetector) {
    this.requestBuilder = new RequestBuilder();
    this.classifier = new ResponseClassifier();
    this.dataStore = dataStore;
    this.scopeDetector = scopeDetector;
  }

  async executeEndpoint(
    composio: Composio,
    connectedAccountId: string,
    endpoint: EndpointDefinition,
    availableScopes: string[]
  ): Promise<EndpointReport> {
    const pathParams = endpoint.parameters.path;
    let pathParamValues: Record<string, string> | undefined;

    if (pathParams.length > 0) {
      pathParamValues = this.resolvePathParameters(pathParams.map((p) => p.name));
      
      if (!pathParamValues || Object.keys(pathParamValues).length === 0) {
        return this.createReport(
          endpoint,
          "error",
          null,
          "Could not resolve required path parameters. No dependency data available.",
          null,
          availableScopes
        );
      }
    }

    const maxAttempts = 3;
    let lastError: any = null;
    let lastStatusCode: number | null = null;
    let lastResponseData: any = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const request =
          attempt === 1
            ? this.requestBuilder.buildRequest(endpoint, pathParamValues)
            : this.requestBuilder.buildAlternativeRequest(
                endpoint,
                pathParamValues,
                attempt
              );

        const result = await composio.tools.proxyExecute({
          endpoint: request.endpoint,
          method: request.method as "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
          connectedAccountId,
          parameters: request.parameters,
          body: request.body,
        });

        lastStatusCode = result.status;
        lastResponseData = result.data;

        const classification = this.classifier.classify(
          result.status,
          result.data,
          null
        );

        if (classification.status === "valid") {
          this.dataStore.storeResult({
            toolSlug: endpoint.tool_slug,
            success: true,
            statusCode: result.status,
            responseData: result.data,
          });
        }

        if (!classification.shouldRetry || attempt === maxAttempts) {
          return this.createReport(
            endpoint,
            classification.status,
            result.status,
            classification.summary,
            this.sanitizeResponseBody(result.data),
            availableScopes
          );
        }
      } catch (error: any) {
        lastError = error;
        lastStatusCode = error.status || null;
        lastResponseData = error.response?.data || error.message;

        if (error.status) {
          const classification = this.classifier.classify(
            error.status,
            error.response?.data,
            error
          );

          if (!classification.shouldRetry || attempt === maxAttempts) {
            return this.createReport(
              endpoint,
              classification.status,
              error.status,
              classification.summary,
              this.sanitizeResponseBody(error.response?.data || error.message),
              availableScopes
            );
          }
        }
      }
    }

    return this.createReport(
      endpoint,
      "error",
      lastStatusCode,
      `Failed after ${maxAttempts} attempts. Last error: ${lastError?.message || "Unknown error"}`,
      this.sanitizeResponseBody(lastResponseData),
      availableScopes
    );
  }

  private resolvePathParameters(paramNames: string[]): Record<string, string> | undefined {
    const resolved: Record<string, string> = {};

    for (const paramName of paramNames) {
      const value = this.dataStore.findIdForParameter(paramName);
      if (value) {
        resolved[paramName] = value;
      }
    }

    if (Object.keys(resolved).length === paramNames.length) {
      return resolved;
    }

    return undefined;
  }

  private createReport(
    endpoint: EndpointDefinition,
    status: EndpointReport["status"],
    httpStatusCode: number | null,
    summary: string,
    responseBody: any,
    availableScopes: string[]
  ): EndpointReport {
    return {
      tool_slug: endpoint.tool_slug,
      method: endpoint.method,
      path: endpoint.path,
      status,
      http_status_code: httpStatusCode,
      response_summary: summary,
      response_body: responseBody,
      required_scopes: endpoint.required_scopes,
      available_scopes: availableScopes,
    };
  }

  private sanitizeResponseBody(data: any): any {
    if (!data) return data;

    const maxLength = 1000;
    const serialized = JSON.stringify(data);

    if (serialized.length > maxLength) {
      try {
        const parsed = JSON.parse(serialized);
        return this.truncateObject(parsed);
      } catch {
        return serialized.substring(0, maxLength) + "... (truncated)";
      }
    }

    return data;
  }

  private truncateObject(obj: any): any {
    if (Array.isArray(obj)) {
      return obj.slice(0, 5).map((item) => this.truncateObject(item));
    }

    if (typeof obj === "object" && obj !== null) {
      const truncated: any = {};
      let count = 0;
      for (const [key, value] of Object.entries(obj)) {
        if (count >= 10) {
          truncated["..."] = "truncated";
          break;
        }
        truncated[key] = this.truncateObject(value);
        count++;
      }
      return truncated;
    }

    return obj;
  }
}
