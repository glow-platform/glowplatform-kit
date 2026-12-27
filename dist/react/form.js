import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { get, useForm } from "react-hook-form";
import { ACTION_REF, InvalidRecordError, GadgetOperationError, CombinedError } from "../compat/client/index.js";
import { splitVariables, useAction, useGlobalAction } from "./action.js";
import { useRecordForForm } from "./read.js";
import { stableKey } from "./util.js";
import { checkReactVersions } from "./versions.js";
const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date);
const DROPPED = ["createdAt", "updatedAt", "__typename"];
function plain(record) {
    if (!isObject(record))
        return {};
    const out = { ...record };
    for (const k of DROPPED)
        delete out[k];
    return out;
}
function withNested(ref, flat) {
    if (ref.kind !== "model" || !ref.model)
        return flat;
    const { id: _id, ...fields } = flat;
    return { ...flat, [ref.model]: { ...fields } };
}
function editsSince(ref, now, before, equal = same) {
    const key = ref.kind === "model" ? ref.model : "";
    const edited = [];
    for (const [k, v] of Object.entries(now)) {
        if (k === key && isObject(v)) {
            for (const [nk, nv] of Object.entries(v))
                if (!equal(nv, before[k]?.[nk]))
                    edited.push([`${k}.${nk}`, nv]);
        }
        else if (!equal(v, before[k]))
            edited.push([k, v]);
    }
    return edited;
}
const sameInput = (a, b) => same(a || a === 0 ? a : null, b || b === 0 ? b : null);
function inputDefault(form, name) {
    const field = get(form.control._fields, name)?._f;
    const inputs = field?.refs ?? [];
    const input = inputs[0];
    if (input?.type === "checkbox" && inputs.length === 1)
        return input.defaultChecked && (input.getAttribute("value") || true);
    if (inputs.length) {
        const checked = inputs.filter((x) => x.defaultChecked).map((x) => x.value);
        return input?.type === "radio" ? checked[0] : checked;
    }
    const control = field?.ref;
    if (control && "options" in control && control.options) {
        const options = Array.from(control.options);
        const selected = options.filter((x) => x.defaultSelected).map((x) => x.value);
        return "multiple" in control && control.multiple ? selected : selected.at(-1) ?? options.find((x) => !x.disabled)?.value;
    }
    return control && "defaultValue" in control ? control.defaultValue : undefined;
}
const left = (from, id, client) => ({ id, client, loaded: false, left: true, cleared: false, keep: false, turn: from.turn + 1 });
const same = (a, b) => stableKey(a) === stableKey(b);
function snapshotValues(value, seen = new WeakMap()) {
    try {
        return structuredClone(value);
    }
    catch { }
    if (value === null || typeof value !== "object")
        return value;
    if (seen.has(value))
        return seen.get(value);
    try {
        const proto = Object.getPrototypeOf(value);
        if (!Array.isArray(value) && proto !== Object.prototype && proto !== null)
            return value;
        const copy = Array.isArray(value) ? [] : {};
        seen.set(value, copy);
        for (const [key, field] of Object.entries(value))
            copy[key] = snapshotValues(field, seen);
        return copy;
    }
    catch {
        return value;
    }
}
function resolve(ref, values, baseline) {
    if (ref.kind !== "model")
        return values;
    const nested = values[ref.model];
    if (!isObject(nested))
        return values;
    const { [ref.model]: _n, ...flat } = values;
    const out = { ...flat };
    for (const [k, v] of Object.entries(nested)) {
        const flatEdited = k in flat && !same(flat[k], baseline[k]);
        const nestedEdited = !same(v, baseline[k]);
        if (!(flatEdited && !nestedEdited))
            out[k] = v;
    }
    return out;
}
export function useActionForm(action, options = {}) {
    const ref = (action?.[ACTION_REF] ?? undefined);
    if (!ref)
        throw new Error("useActionForm needs an action from the browser api, such as api.notification.update");
    const isModel = ref.kind === "model";
    const { findBy, pause = false, select, send, onSubmit, onSuccess, onError, ...formOptions } = options;
    const hasId = findBy !== undefined && findBy !== null && findBy !== "";
    const finding = hasId && !pause;
    useEffect(() => void checkReactVersions(), []);
    const [modelResult, runModel] = useAction(isModel ? action : noModelAction, select ? { select } : undefined);
    const [globalResult, runGlobal] = useGlobalAction(isModel ? noGlobalAction : action);
    const run = isModel ? runModel : runGlobal;
    const actionResult = isModel ? modelResult : globalResult;
    const id = hasId ? String(findBy) : undefined;
    const client = ref.client;
    const [stored, setHeld] = useState({ id, client, loaded: false, left: false, cleared: false, keep: false, turn: 0 });
    let held = stored;
    const form = useForm(formOptions);
    const initial = formOptions.values ?? withNested(ref, { ...formOptions.defaultValues });
    const untouched = held.client !== client && held.id === undefined && id === undefined
        && editsSince(ref, form.getValues(), initial, sameInput)
            .every(([name, value]) => get(initial, name) === undefined && sameInput(value, inputDefault(form, name)));
    if (untouched) {
    }
    else if (held.client !== client || (id !== undefined && held.id !== undefined && held.id !== id)) {
        held = left(held, id, client);
    }
    else if (held.id === undefined && id !== undefined) {
        held = { ...held, id };
    }
    const madeIn = held.turn;
    const currentTurn = useRef(madeIn);
    currentTurn.current = madeIn;
    const [found, refetch] = useRecordForForm(ref.kind === "model" && ref.manager ? ref.manager : noManager, finding ? String(findBy) : "", {
        ...(select ? { select } : {}),
        pause: !finding,
    }, held.turn);
    if (hasId && !isModel)
        throw new Error("useActionForm: findBy needs a model action");
    const delay = useRef(250);
    useEffect(() => {
        if (!held.keep || !finding || !found.error) {
            delay.current = 250;
            return;
        }
        if (found.fetching || !(found.error instanceof CombinedError && found.error.networkError))
            return;
        const timer = setTimeout(() => {
            delay.current = Math.min(delay.current * 2, 30_000);
            refetch();
        }, delay.current);
        return () => clearTimeout(timer);
    }, [held.keep, finding, found.error, found.fetching, refetch]);
    const baseline = useRef({});
    const latestSubmit = useRef(0);
    const currentFindBy = useRef(findBy);
    currentFindBy.current = findBy;
    const currentClient = useRef(client);
    currentClient.current = client;
    const record = found.data;
    const isReady = hasId ? held.loaded || (!finding && !held.left) : !held.left || held.cleared;
    const currentReady = useRef(isReady);
    currentReady.current = isReady;
    const currentLoaded = useRef(held.loaded);
    currentLoaded.current = held.loaded;
    useEffect(() => {
        const defaults = formOptions.defaultValues;
        if (untouched) {
            stored.client = client;
            return;
        }
        let now = held;
        if (held.left && !held.cleared) {
            baseline.current = {};
            for (const name of [...form.control._names.mount])
                form.setValue(name, inputDefault(form, name));
            form.reset(initial);
            now = { ...held, cleared: true };
        }
        else if (finding && record && !held.loaded) {
            const flat = plain(record);
            const typed = held.keep ? editsSince(ref, form.getValues(), withNested(ref, baseline.current)) : [];
            baseline.current = { ...defaults, ...flat };
            form.reset(withNested(ref, { ...defaults, ...flat }));
            for (const [name, v] of typed)
                form.setValue(name, v, { shouldDirty: true });
            now = { ...held, loaded: true, left: false, keep: false };
        }
        if (now !== stored)
            setHeld((h) => (h === stored ? now : h));
    }, [finding, record, id, client, stored]);
    const failed = useCallback((error) => {
        if (currentClient.current !== client)
            return onError?.(error);
        if (error instanceof InvalidRecordError) {
            for (const v of error.validationErrors) {
                form.setError(isModel ? `${ref.kind === "model" ? ref.model : ""}.${v.apiIdentifier}` : v.apiIdentifier, { message: v.message });
            }
            if (error.validationErrors.length === 0)
                form.setError("root", { message: error.message });
        }
        else if (error instanceof GadgetOperationError) {
            form.setError("root", { message: error.message.replace(`${error.code}: `, "") });
        }
        else if (error instanceof CombinedError) {
            if (error.networkError)
                form.setError("root", { message: error.networkError.message });
            else
                for (const e of error.graphQLErrors)
                    form.setError("root", { message: e.message.replace(`${e.extensions.code}: `, "") });
        }
        else {
            form.setError("root", { message: error.message });
        }
        onError?.(error);
    }, [form, onError, ref, client]);
    const submit = useCallback(async (event) => {
        const submission = ++latestSubmit.current;
        const turn = currentTurn.current;
        let result;
        let submitted;
        let snapshot;
        form.clearErrors();
        const current = currentFindBy.current;
        const none = current === undefined || current === null || current === "";
        const otherRecord = hasId ? (none ? currentTurn.current !== madeIn : String(current) !== String(findBy)) : !none;
        const switched = otherRecord || currentClient.current !== client;
        if (!currentReady.current || switched) {
            event?.preventDefault?.();
            const error = new Error("The record is not loaded, so nothing was saved");
            failed(error);
            return { data: null, fetching: false, error, stale: false };
        }
        const edits = hasId && !currentLoaded.current && ref.kind === "model" ? pausedEdits(form, ref.model) : undefined;
        if (edits)
            snapshot = snapshotValues(form.getValues());
        await form.handleSubmit(async (values) => {
            snapshot ??= snapshotValues(values);
            const resolved = resolve(ref, values, baseline.current);
            let variables = shape(ref, edits ? edits(values) : resolved);
            if (send)
                variables = only(variables, typeof send === "function" ? send() : send, ref);
            if (edits && !Object.keys(variables).length) {
                const error = new Error("No edited fields to save while the record is not loaded");
                result = { data: null, fetching: false, error, stale: false };
                return failed(error);
            }
            submitted = edits ? { ...resolved, ...variables } : resolved;
            if (isModel && hasId)
                variables.id = String(findBy);
            else if (isModel && values.id !== undefined)
                variables.id = String(values.id);
            onSubmit?.();
            result = await run(variables);
            if (result.error)
                return failed(result.error);
            onSuccess?.(result.data);
        }, (errors) => onError?.(Object.assign(new Error("The form has validation errors"), { errors })))(event);
        const sameRecord = String(currentFindBy.current) === String(findBy) && currentClient.current === client;
        if (submission === latestSubmit.current && sameRecord && hasId && submitted && snapshot && result && !result.error) {
            if (currentTurn.current !== turn) {
                setHeld((h) => {
                    if (h.id !== String(findBy) || h.client !== client)
                        return h;
                    const again = left(h, h.id, client);
                    return h.loaded ? { ...again, cleared: true, keep: true } : again;
                });
                return result;
            }
            const flat = { ...plain(submitted), ...plain(result.data) };
            baseline.current = { ...formOptions.defaultValues, ...flat };
            const edited = editsSince(ref, form.getValues(), snapshot);
            form.reset(withNested(ref, flat), { keepIsSubmitted: true, keepIsSubmitSuccessful: true, keepSubmitCount: true });
            for (const [name, v] of edited)
                form.setValue(name, v, { shouldDirty: true });
        }
        return result;
    }, [form, ref, client, send, hasId, findBy, madeIn, run, failed, onSubmit, onSuccess, onError]);
    const formState = useMemo(() => new Proxy(form.formState, {
        get(target, prop) {
            if (prop === "isLoading")
                return target.isLoading || (finding && !isReady && !found.error);
            if (prop === "isReady")
                return isReady;
            if (prop === "isSubmitting")
                return target.isSubmitting || actionResult.fetching;
            if (prop === "isSubmitSuccessful")
                return target.isSubmitSuccessful && !actionResult.fetching && !actionResult.error;
            return Reflect.get(target, prop);
        },
    }), [form.formState, finding, isReady, found.error, actionResult.fetching, actionResult.error]);
    return { ...form, formState, submit, error: found.error ?? actionResult.error ?? null, actionData: actionResult.data, isReady };
}
function pausedEdits(form, model) {
    const raw = form.getValues();
    const changed = (name) => {
        if (form.getFieldState(name).isDirty)
            return true;
        const start = get(form.control._defaultValues, name);
        return !same(get(raw, name), start === undefined ? inputDefault(form, name) : start);
    };
    const flat = Object.keys(raw).filter((key) => key !== model && changed(key));
    const nested = Object.keys(raw[model] ?? {}).filter((key) => changed(`${model}.${key}`));
    return (values) => Object.fromEntries([
        ...flat.map((key) => [key, values[key]]),
        ...nested.map((key) => [key, values[model]?.[key]]),
    ]);
}
function shape(ref, values) {
    const { params } = splitVariables(ref, values);
    const out = {};
    for (const [k, v] of Object.entries(params))
        if (v !== undefined)
            out[k] = v;
    return out;
}
function only(variables, names, ref) {
    const prefix = ref.kind === "model" ? `${ref.model}.` : "";
    const keep = new Set(names.map((n) => (prefix && n.startsWith(prefix) ? n.slice(prefix.length) : n)));
    return Object.fromEntries(Object.entries(variables).filter(([k]) => keep.has(k)));
}
const noModelAction = Object.assign(() => undefined, { [ACTION_REF]: { kind: "model", model: "", action: "" } });
const noGlobalAction = Object.assign(() => undefined, { [ACTION_REF]: { kind: "global", action: "" } });
const noManager = {};
