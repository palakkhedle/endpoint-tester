import type { Composio } from "@composio/core";

export class ScopeDetector {
  private cachedScopes: string[] | null = null;

  async getAvailableScopes(
    composio: Composio,
    connectedAccountId: string
  ): Promise<string[]> {
    if (this.cachedScopes !== null) {
      return this.cachedScopes;
    }

    try {
      const account = await composio.connectedAccounts.get(connectedAccountId);

      if (account && (account as any).connectionParams) {
        const params = (account as any).connectionParams;
        if (params.scope) {
          const scopes = params.scope.split(" ");
          this.cachedScopes = scopes;
          return scopes;
        }
      }
    } catch (error) {
      console.warn("Could not fetch available scopes:", error);
    }

    this.cachedScopes = [];
    return [];
  }

  hasSufficientScopes(
    requiredScopes: string[],
    availableScopes: string[]
  ): boolean {
    if (availableScopes.length === 0) {
      return true;
    }

    return requiredScopes.every((required) =>
      availableScopes.some((available) => available.includes(required))
    );
  }
}
