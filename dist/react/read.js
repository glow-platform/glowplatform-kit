import { useCallback, useEffect, useMemo, useState } from "react";
import { encodeSelect, LIVE_INTERVAL_MS, SHARED_READS } from "../compat/client/index.js";
import { liveKey } from "../compat/client/records.js";
import { clientError, stableKey } from "./util.js";
import { checkReactVersions } from "./versions.js";
export const LIVE_MAX_BACKOFF_MS = 30_000;
const answers = (s, key, manager, turn) => s.key === key && s.manager === manager && s.turn === turn;
const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
function useRead(method, manager, id, options, keepPrevious = false, turn = 0) {
    const { pause = false, requestPolicy: _policy, ...args } = options ?? {};
    const encoded = args.select ? encodeSelect(args.select) : null;
    const select = stableKey(encoded);
    const key = stableKey([method, id === undefined ? null : String(id), encoded, { ...args, select: undefined }]);
    const [tick, setTick] = useState(0);
    const [state, setState] = useState({ key: "", manager: undefined, turn, select: "", data: undefined, error: undefined, fetching: false });
    useEffect(() => void checkReactVersions(), []);
    useEffect(() => {
        if (pause)
            return;
        let cancelled = false;
        let timer;
        setState((s) => (answers(s, key, manager, turn) ? { ...s, fetching: true } : s));
        const reads = manager?.[SHARED_READS] ?? manager;
        const read = () => {
            const readArgs = { ...args, live: undefined };
            return Promise.resolve(method === "findOne" || method === "maybeFindOne" ? reads[method](String(id), readArgs) : reads[method](readArgs));
        };
        const apply = (value) => {
            if (!cancelled)
                setState({ key, manager, turn, select, data: value === null ? null : value, error: undefined, fetching: false });
        };
        const fail = (error) => {
            if (!cancelled)
                setState((s) => ({ key, manager, turn, select, data: answers(s, key, manager, turn) ? s.data : undefined, error: clientError(error), fetching: false }));
        };
        if (!args.live) {
            read().then(apply, fail);
            return () => {
                cancelled = true;
            };
        }
        const base = manager?.[LIVE_INTERVAL_MS] ?? 2000;
        let failures = 0;
        let inflight = false;
        let lastJson;
        let showingError = false;
        const schedule = () => {
            clearTimeout(timer);
            if (cancelled || hidden())
                return;
            timer = setTimeout(() => void poll(), failures === 0 ? base : Math.min(LIVE_MAX_BACKOFF_MS, base * 2 ** failures));
        };
        const poll = async () => {
            if (cancelled || inflight)
                return;
            inflight = true;
            try {
                const value = await read();
                failures = 0;
                const json = liveKey(value);
                if (json !== lastJson || showingError) {
                    lastJson = json;
                    showingError = false;
                    apply(value);
                }
            }
            catch (error) {
                failures += 1;
                showingError = true;
                fail(error);
            }
            finally {
                inflight = false;
                schedule();
            }
        };
        const onVisible = () => {
            if (hidden())
                return clearTimeout(timer);
            clearTimeout(timer);
            void poll();
        };
        if (typeof document !== "undefined")
            document.addEventListener("visibilitychange", onVisible);
        void poll();
        return () => {
            cancelled = true;
            clearTimeout(timer);
            if (typeof document !== "undefined")
                document.removeEventListener("visibilitychange", onVisible);
        };
    }, [key, pause, manager, turn, tick]);
    const result = useMemo(() => {
        if (pause)
            return answers(state, key, manager, turn) ? { data: state.data, fetching: false, error: state.error, stale: false } : { data: undefined, fetching: false, error: undefined, stale: false };
        if (!answers(state, key, manager, turn)) {
            const kept = keepPrevious && state.manager === manager && state.select === select ? state.data : undefined;
            return { data: kept, fetching: true, error: undefined, stale: kept !== undefined };
        }
        return { data: state.data, fetching: state.fetching, error: state.error, stale: state.fetching && state.data !== undefined };
    }, [pause, key, state, keepPrevious, manager, turn, select]);
    const refetch = useCallback(() => setTick((t) => t + 1), []);
    return [result, refetch];
}
export function useFindMany(manager, options) {
    const { keepPreviousData, ...read } = options ?? {};
    return useRead("findMany", manager, undefined, read, keepPreviousData === true);
}
export function useFindFirst(manager, options) {
    return useRead("maybeFindFirst", manager, undefined, options);
}
export function useFindOne(manager, id, options) {
    return useRead("findOne", manager, id, options);
}
export function useRecordForForm(manager, id, options, turn) {
    return useRead("findOne", manager, id, options, false, turn);
}
export function useMaybeFindFirst(manager, options) {
    return useRead("maybeFindFirst", manager, undefined, options);
}
export function useMaybeFindOne(manager, id, options) {
    return useRead("maybeFindOne", manager, id, options);
}
