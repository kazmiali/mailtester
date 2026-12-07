/**
 * Minimal type stubs for third-party modules used in documentation examples, so that
 * scripts/check-docs.mjs can type-check how the examples use @mailtester/core without
 * installing those frameworks. Only the members the examples use are declared.
 */
declare module 'express' {
  namespace express {
    interface Request {
      body: any;
    }
    interface Response {
      status(code: number): Response;
      json(body?: unknown): Response;
      locals: Record<string, unknown>;
    }
    type NextFunction = (error?: unknown) => void;
    type Handler = (req: Request, res: Response, next: NextFunction) => unknown;
    interface Application {
      use(...handlers: unknown[]): Application;
      get(path: string, ...handlers: Handler[]): Application;
      post(path: string, ...handlers: Handler[]): Application;
      listen(port: number, callback?: () => void): unknown;
    }
    function json(options?: { limit?: string }): Handler;
  }
  function express(): express.Application;
  export default express;
}
