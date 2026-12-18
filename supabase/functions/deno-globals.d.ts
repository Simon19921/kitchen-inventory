// The few Deno APIs the functions use, for type-checking under Node's TypeScript only.
declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (req: Request) => Response | Promise<Response>): unknown
}
