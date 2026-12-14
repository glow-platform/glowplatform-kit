const expected = new WeakSet();
export function expectedRetry(error) {
    expected.add(error);
    return error;
}
export function isExpectedRetry(error) {
    return error instanceof Error && expected.has(error);
}
