// The module `pnpm build` writes into .locked-data/ for the function in functions/. It is not in the
// repository and the type-check runs before any build, so its shape is declared here.
declare module "*/.locked-data/index.js" {
  export const files: Record<string, string>;
  export const blocks: Record<string, { level: "member" | "paid"; files: string[] }>;
}
