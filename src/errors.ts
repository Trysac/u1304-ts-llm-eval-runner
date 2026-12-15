/**
 * Single base error for every eval-runner failure.
 *
 * Each instance carries a stable machine-readable `code` so callers can
 * branch on failure kinds without parsing messages. Messages never contain
 * secrets or more than 200 characters of input.
 */
export class EvalRunError extends Error {
  /** Stable machine-readable failure code, e.g. `EVALRUN_YAML`. */
  readonly code: string;

  /**
   * @param code - Stable machine-readable failure code.
   * @param message - Human-readable description without sensitive data.
   */
  constructor(code: string, message: string) {
    super(message);
    this.name = "EvalRunError";
    this.code = code;
  }
}
