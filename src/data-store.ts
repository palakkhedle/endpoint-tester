export interface ExecutionResult {
  toolSlug: string;
  success: boolean;
  statusCode: number | null;
  responseData: any;
  extractedIds?: Record<string, string[]>;
}

export class DataStore {
  private results: Map<string, ExecutionResult> = new Map();

  storeResult(result: ExecutionResult): void {
    this.results.set(result.toolSlug, result);
  }

  getResult(toolSlug: string): ExecutionResult | undefined {
    return this.results.get(toolSlug);
  }

  extractIdsFromResponse(responseData: any, resourceType: string): string[] {
    const ids: string[] = [];

    if (!responseData) return ids;

    const idField = `${resourceType}Id`;
    const pluralField = `${resourceType}s`;

    if (Array.isArray(responseData)) {
      for (const item of responseData) {
        if (item.id) ids.push(item.id);
      }
    } else if (typeof responseData === "object") {
      if (responseData[pluralField] && Array.isArray(responseData[pluralField])) {
        for (const item of responseData[pluralField]) {
          if (item.id) ids.push(item.id);
        }
      }

      if (responseData.items && Array.isArray(responseData.items)) {
        for (const item of responseData.items) {
          if (item.id) ids.push(item.id);
        }
      }

      if (responseData.data && Array.isArray(responseData.data)) {
        for (const item of responseData.data) {
          if (item.id) ids.push(item.id);
        }
      }

      if (responseData.id) {
        ids.push(responseData.id);
      }
    }

    return ids.filter((id) => typeof id === "string" && id.length > 0);
  }

  findIdForParameter(paramName: string): string | null {
    const resourceType = paramName.replace(/Id$/, "").toLowerCase();

    for (const result of this.results.values()) {
      if (!result.success || !result.responseData) continue;

      const ids = this.extractIdsFromResponse(result.responseData, resourceType);
      if (ids.length > 0) {
        return ids[0];
      }

      const allIds = this.extractAllIds(result.responseData);
      if (allIds.length > 0) {
        return allIds[0];
      }
    }

    return null;
  }

  private extractAllIds(data: any): string[] {
    const ids: string[] = [];

    if (!data) return ids;

    if (Array.isArray(data)) {
      for (const item of data) {
        ids.push(...this.extractAllIds(item));
      }
    } else if (typeof data === "object") {
      for (const [key, value] of Object.entries(data)) {
        if (key === "id" && typeof value === "string") {
          ids.push(value);
        } else if (typeof value === "object") {
          ids.push(...this.extractAllIds(value));
        }
      }
    }

    return ids;
  }
}
