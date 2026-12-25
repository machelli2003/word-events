export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}
export const notFound = (what: string) => new HttpError(404, `${what} was not found.`);
