import type { EndpointDefinition } from "./types";

export interface DependencyInfo {
  endpoint: EndpointDefinition;
  pathParams: string[];
  dependencies: string[];
}

export class DependencyResolver {
  private endpointMap: Map<string, EndpointDefinition>;
  private dependencyGraph: Map<string, DependencyInfo>;

  constructor(endpoints: EndpointDefinition[]) {
    this.endpointMap = new Map(endpoints.map((e) => [e.tool_slug, e]));
    this.dependencyGraph = new Map();
    this.buildDependencyGraph(endpoints);
  }

  private buildDependencyGraph(endpoints: EndpointDefinition[]): void {
    for (const endpoint of endpoints) {
      const pathParams = endpoint.parameters.path.map((p) => p.name);
      const dependencies = this.findDependencies(endpoint, endpoints);

      this.dependencyGraph.set(endpoint.tool_slug, {
        endpoint,
        pathParams,
        dependencies,
      });
    }
  }

  private findDependencies(
    endpoint: EndpointDefinition,
    allEndpoints: EndpointDefinition[]
  ): string[] {
    const dependencies: string[] = [];
    const pathParams = endpoint.parameters.path;

    if (pathParams.length === 0) {
      return dependencies;
    }

    for (const param of pathParams) {
      const potentialProviders = this.findPotentialProviders(
        param.name,
        endpoint,
        allEndpoints
      );
      if (potentialProviders.length > 0) {
        dependencies.push(potentialProviders[0]);
      }
    }

    return dependencies;
  }

  private findPotentialProviders(
    paramName: string,
    targetEndpoint: EndpointDefinition,
    allEndpoints: EndpointDefinition[]
  ): string[] {
    const providers: string[] = [];
    const resourceType = this.extractResourceType(paramName);

    for (const endpoint of allEndpoints) {
      if (endpoint.tool_slug === targetEndpoint.tool_slug) continue;
      if (endpoint.parameters.path.length > 0) continue;
      if (endpoint.method !== "GET") continue;

      const pathLower = endpoint.path.toLowerCase();
      const descLower = endpoint.description.toLowerCase();

      if (
        pathLower.includes(resourceType) ||
        descLower.includes(`list`) ||
        descLower.includes(`get all`)
      ) {
        if (this.isSameResourceFamily(endpoint.path, targetEndpoint.path)) {
          providers.push(endpoint.tool_slug);
        }
      }
    }

    return providers;
  }

  private extractResourceType(paramName: string): string {
    return paramName.replace(/Id$/, "").toLowerCase();
  }

  private isSameResourceFamily(path1: string, path2: string): boolean {
    const segments1 = path1.split("/").filter((s) => s && !s.startsWith("{"));
    const segments2 = path2.split("/").filter((s) => s && !s.startsWith("{"));

    const commonSegments = segments1.filter((s) => segments2.includes(s));
    return commonSegments.length >= 2;
  }

  getDependencies(toolSlug: string): DependencyInfo | undefined {
    return this.dependencyGraph.get(toolSlug);
  }

  getExecutionOrder(): string[] {
    const visited = new Set<string>();
    const order: string[] = [];

    const visit = (slug: string) => {
      if (visited.has(slug)) return;
      visited.add(slug);

      const info = this.dependencyGraph.get(slug);
      if (info) {
        for (const dep of info.dependencies) {
          visit(dep);
        }
      }
      order.push(slug);
    };

    for (const slug of this.dependencyGraph.keys()) {
      visit(slug);
    }

    return order;
  }

  getEndpoint(toolSlug: string): EndpointDefinition | undefined {
    return this.endpointMap.get(toolSlug);
  }
}
