// IDE TypeScript shim for Supabase Edge Functions when Deno VS Code extension is not installed.
// Ignored by Deno / Supabase Edge Runtime at deploy time.

declare namespace Deno {
  export function serve(
    handler: (req: Request) => Response | Promise<Response>
  ): void;
  export const env: {
    get(key: string): string | undefined;
  };
}

declare module "https://esm.sh/@supabase/supabase-js@2" {
  export interface SupabaseQueryResult<T = Record<string, unknown>> {
    data: T[] | null;
    error: { message: string } | null;
  }
  export interface SupabaseQueryBuilder {
    select(columns?: string): SupabaseQueryBuilder;
    update(values: Record<string, unknown>): SupabaseQueryBuilder;
    like(column: string, pattern: string): SupabaseQueryBuilder;
    eq(column: string, value: unknown): SupabaseQueryBuilder;
    order(column: string, options?: { ascending?: boolean }): SupabaseQueryBuilder;
    limit(count: number): Promise<SupabaseQueryResult>;
    then<TResult1 = SupabaseQueryResult, TResult2 = never>(
      onfulfilled?: ((value: SupabaseQueryResult) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ): Promise<TResult1 | TResult2>;
  }
  export interface SupabaseClient {
    from(table: string): SupabaseQueryBuilder;
  }
  export function createClient(url: string, key: string): SupabaseClient;
}
