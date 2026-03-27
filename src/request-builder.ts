import type { EndpointDefinition, ParameterDef } from "./types";

export interface BuiltRequest {
  endpoint: string;
  method: string;
  parameters?: Array<{ in: "query" | "header"; name: string; value: string | number }>;
  body?: any;
}

export class RequestBuilder {
  buildRequest(
    endpoint: EndpointDefinition,
    pathParamValues?: Record<string, string>
  ): BuiltRequest {
    let path = endpoint.path;

    if (pathParamValues) {
      for (const [key, value] of Object.entries(pathParamValues)) {
        path = path.replace(`{${key}}`, value);
      }
    }

    const request: BuiltRequest = {
      endpoint: path,
      method: endpoint.method,
    };

    const queryParams = this.buildQueryParameters(endpoint.parameters.query);
    if (queryParams.length > 0) {
      request.parameters = queryParams;
    }

    if (endpoint.parameters.body) {
      request.body = this.buildRequestBody(endpoint.parameters.body.fields);
    }

    return request;
  }

  private buildQueryParameters(
    queryParams: ParameterDef[]
  ): Array<{ in: "query" | "header"; name: string; value: string | number }> {
    const params: Array<{ in: "query" | "header"; name: string; value: string | number }> = [];

    for (const param of queryParams) {
      if (param.required) {
        params.push({
          in: "query",
          name: param.name,
          value: this.generateDefaultValue(param),
        });
      } else if (this.shouldIncludeOptionalParam(param)) {
        params.push({
          in: "query",
          name: param.name,
          value: this.generateDefaultValue(param),
        });
      }
    }

    return params;
  }

  private shouldIncludeOptionalParam(param: ParameterDef): boolean {
    const safeParams = ["maxResults", "limit", "pageSize"];
    return safeParams.includes(param.name);
  }

  private buildRequestBody(fields: ParameterDef[]): any {
    const body: any = {};

    for (const field of fields) {
      if (field.required) {
        body[field.name] = this.generateBodyFieldValue(field);
      }
    }

    return body;
  }

  private generateBodyFieldValue(param: ParameterDef): any {
    const nameLower = param.name.toLowerCase();
    const descLower = param.description.toLowerCase();

    if (param.type === "integer" || param.type === "number") {
      return 1;
    }

    if (param.type === "boolean") {
      return false;
    }

    if (param.type === "object") {
      if (nameLower === "start" || descLower.includes("start time")) {
        return {
          dateTime: new Date(Date.now() + 3600000).toISOString(),
          timeZone: "UTC",
        };
      }
      if (nameLower === "end" || descLower.includes("end time")) {
        return {
          dateTime: new Date(Date.now() + 7200000).toISOString(),
          timeZone: "UTC",
        };
      }
      if (nameLower === "message") {
        return {
          raw: this.createBase64Email(),
        };
      }
      return {};
    }

    if (nameLower === "raw" && descLower.includes("base64")) {
      return this.createBase64Email();
    }

    if (nameLower === "summary" || nameLower === "title") {
      return "Test Event - Agent Validation";
    }

    if (nameLower === "description") {
      return "Automated endpoint validation test";
    }

    return "";
  }

  private generateDefaultValue(param: ParameterDef): string | number {
    const nameLower = param.name.toLowerCase();
    const descLower = param.description.toLowerCase();

    if (param.type === "integer" || param.type === "number") {
      if (nameLower.includes("max") || nameLower.includes("limit")) {
        return 10;
      }
      return 1;
    }

    if (param.type === "boolean") {
      return "false";
    }

    if (param.type === "object") {
      return "";
    }

    if (nameLower === "raw" && descLower.includes("base64")) {
      return this.createBase64Email();
    }

    if (nameLower === "summary" || nameLower === "title") {
      return "Test Event - Agent Validation";
    }

    if (nameLower === "description") {
      return "Automated endpoint validation test";
    }

    if (nameLower.includes("time") && param.type === "string") {
      return new Date().toISOString();
    }

    return "";
  }

  private createBase64Email(): string {
    const email = [
      "From: test@example.com",
      "To: test@example.com",
      "Subject: Test Email - Endpoint Validation",
      "",
      "This is a test email for endpoint validation.",
    ].join("\r\n");

    return Buffer.from(email).toString("base64url");
  }

  buildAlternativeRequest(
    endpoint: EndpointDefinition,
    pathParamValues?: Record<string, string>,
    attempt: number = 1
  ): BuiltRequest {
    const request = this.buildRequest(endpoint, pathParamValues);

    if (attempt === 2 && request.parameters) {
      request.parameters = request.parameters.filter(
        (p) => !["maxResults", "limit"].includes(p.name)
      );
    }

    if (attempt === 3) {
      request.parameters = [];
    }

    return request;
  }
}
