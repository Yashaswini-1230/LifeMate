import { auth } from "./firebase";
import { logoutUser } from "./auth";
import { withSecureDatabase } from "./secureDatabase";

let testing = false;

export async function runSecureSessionTest(): Promise<string[]> {
  if (!__DEV__) {
    throw new Error("Available only in development.");
  }

  if (testing) {
    throw new Error("Session test is already running.");
  }

  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please sign in first.");
  }

  testing = true;

  const results: string[] = [];

  let releaseOperation!: () => void;
  let markStarted!: () => void;

  let activeStarted = false;
  let queuedExecuted = false;
  let newExecuted = false;

  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });

  const release = new Promise<void>((resolve) => {
    releaseOperation = resolve;
  });

  const isSessionError = (error: unknown): boolean =>
    error instanceof Error &&
    error.message === "Invalid or expired user session.";

  try {
    // Start an active database operation.
    const active = withSecureDatabase(uid, async (db) => {
      activeStarted = true;
      markStarted();

      await release;

      await db.getFirstAsync("SELECT 1;");
    }).then(
      () => false,
      isSessionError
    );

    await Promise.race([
      started,
      active.then(() => {
        if (!activeStarted) {
          throw new Error("Active operation failed to start.");
        }
      }),
    ]);

    results.push(
      "PASS: Active database operation started"
    );

    // Queue another database operation.
    const queued = withSecureDatabase(uid, async () => {
      queuedExecuted = true;
    }).then(
      () => false,
      isSessionError
    );

    // Start centralized logout.
    const logout = logoutUser().then(
      () => true,
      () => false
    );

    // Attempt a new operation during logout.
    let newRejected = false;

    const newOperation = Promise.resolve()
      .then(() =>
        withSecureDatabase(uid, async () => {
          newExecuted = true;
        })
      )
      .then(
        () => false,
        isSessionError
      );

    // Check rejection without blocking the active operation.
    newRejected = await Promise.race([
      newOperation,
      new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), 1000);
      }),
    ]);

    results.push(
      newRejected && !newExecuted
        ? "PASS: New operation rejected during logout"
        : "FAIL: New operation was not correctly rejected"
    );

    results.push(
      auth.currentUser?.uid === uid
        ? "PASS: Logout waits for active operation"
        : "FAIL: Logout completed too early"
    );

    // Allow the active operation to finish.
    releaseOperation();

    const activeRejected = await active;
    const queuedRejected = await queued;
    const logoutCompleted = await logout;

    await newOperation;

    results.push(
      activeRejected
        ? "PASS: Old active operation result rejected"
        : "FAIL: Active operation result was not rejected"
    );

    results.push(
      queuedRejected && !queuedExecuted
        ? "PASS: Queued operation rejected"
        : "FAIL: Queued operation was not correctly rejected"
    );

    results.push(
      logoutCompleted && auth.currentUser === null
        ? "PASS: Firebase logout completed safely"
        : "FAIL: Firebase logout failed"
    );

    // Verify database access after logout.
    let loggedOutRejected = false;

    try {
      await withSecureDatabase(uid, async () => {});
    } catch (error) {
      loggedOutRejected = isSessionError(error);
    }

    results.push(
      loggedOutRejected
        ? "PASS: Database access blocked after logout"
        : "FAIL: Database access allowed after logout"
    );

    return results;
  } finally {
    releaseOperation();
    testing = false;
  }
}