import { apiFetch } from "../api.js";
import React, { useEffect, useId, useRef, useState } from "react";
import "../anam-connection.css";

const MAX_IMAGE_BYTES = 4500000;
const safeImage = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
};
const readData = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () =>
      reject(new Error("This image could not be read. Choose another file."));
    reader.readAsDataURL(file);
  });
const loadImage = (source) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The image could not be opened."));
    image.src = source;
  });
export function AnamConnection({ notify, onChange }) {
  const id = useId();
  const [status, setStatus] = useState({ mode: "loading" });
  const [apiKey, setApiKey] = useState(""),
    [avatarId, setAvatarId] = useState("");
  const [avatars, setAvatars] = useState([]),
    [page, setPage] = useState(1),
    [hasMore, setHasMore] = useState(false);
  const [createdAvatar, setCreatedAvatar] = useState(null);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [image, setImage] = useState(null),
    [name, setName] = useState("Noor"),
    [imageProcessing, setImageProcessing] = useState("preserve");
  const mounted = useRef(false),
    request = useRef(null),
    imageJob = useRef(0),
    statusRevision = useRef(0);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    apiFetch("/api/avatar/status", { signal: controller.signal })
      .then((r) => r.json())
      .then((value) => {
        if (
          mounted.current &&
          !controller.signal.aborted &&
          statusRevision.current === 0
        ) {
          setStatus(value);
          setAvatarId(value.avatarId || value.avatar?.id || "");
        }
      })
      .catch(() => {
        if (
          mounted.current &&
          !controller.signal.aborted &&
          statusRevision.current === 0
        )
          setStatus({
            mode: "unavailable",
            error: "The character connection could not be checked.",
          });
      });
    return () => {
      mounted.current = false;
      imageJob.current++;
      controller.abort();
      request.current?.abort();
    };
  }, []);
  async function action(label, path, body, after) {
    if (request.current) return;
    const controller = new AbortController();
    statusRevision.current++;
    request.current = controller;
    setBusy(label);
    setError("");
    setSuccess("");
    const timeout = setTimeout(
      () => controller.abort("timeout"),
      label === "Creating" ? 150000 : 25000,
    );
    try {
      const response = await apiFetch(path, {
        method: body === undefined ? "GET" : "POST",
        headers:
          body === undefined ? {} : { "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
      const value = await response.json().catch(() => null);
      if (!response.ok || !value)
        throw new Error(
          typeof value?.error === "string"
            ? value.error.slice(0, 500)
            : "The character service could not complete this step. Please retry.",
        );
      if (
        !mounted.current ||
        controller.signal.aborted ||
        request.current !== controller
      )
        return;
      await after?.(value, controller.signal);
    } catch (failure) {
      if (
        mounted.current &&
        request.current === controller &&
        (!controller.signal.aborted || controller.signal.reason === "timeout")
      )
        setError(
          controller.signal.aborted
            ? label === "Creating"
              ? "Avatar creation took too long to confirm. Check your Anam avatars before trying again; a second request could create a duplicate."
              : "This step took too long. Please retry."
            : failure instanceof TypeError
              ? "The app could not reach its server. Please retry."
              : failure.message,
        );
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
      if (mounted.current) {
        setBusy("");
        setApiKey("");
      }
    }
  }
  async function refreshStatus(signal) {
    signal?.throwIfAborted();
    const response = await apiFetch("/api/avatar/status", { signal });
    const value = await response.json().catch(() => null);
    if (!response.ok || !value)
      throw new Error("The updated character connection could not be checked.");
    signal?.throwIfAborted();
    if (mounted.current && value) {
      setStatus(value);
      setAvatarId(value.avatarId || value.avatar?.id || "");
      onChange?.(value);
    }
  }
  function connect(event) {
    event.preventDefault();
    const key = apiKey.trim();
    if (!key || request.current) return;
    setApiKey("");
    void action(
      "Connecting",
      "/api/connection/anam",
      { apiKey: key },
      async (_, signal) => {
        await refreshStatus(signal);
        if (!mounted.current || signal.aborted) return;
        setSuccess(
          "Anam is connected. Choose an existing avatar or create Noor below.",
        );
      },
    );
  }
  function listAvatars(nextPage = 1) {
    void action(
      "Loading avatars",
      `/api/avatar/avatars?page=${nextPage}`,
      undefined,
      (value) => {
        if (!Array.isArray(value.avatars))
          throw new Error("The avatar list could not be read.");
        setAvatars((current) =>
          nextPage === 1
            ? value.avatars
            : [
                ...current,
                ...value.avatars.filter(
                  (item) => !current.some((old) => old.id === item.id),
                ),
              ],
        );
        setPage(nextPage);
        setHasMore(value.hasMore === true);
      },
    );
  }
  function selectAvatar(event) {
    event.preventDefault();
    if (!avatarId.trim()) return;
    void action(
      "Selecting",
      "/api/avatar/select",
      { avatarId: avatarId.trim() },
      async (_, signal) => {
        await refreshStatus(signal);
        if (!mounted.current || signal.aborted) return;
        setSuccess("This avatar is selected for animated conversations.");
        notify?.("Noor’s animated character is selected.");
      },
    );
  }
  async function chooseFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const job = ++imageJob.current;
    setError("");
    setSuccess("");
    setImage(null);
    setImageProcessing("preserve");
    try {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > MAX_IMAGE_BYTES
      )
        throw new Error(
          "Choose a PNG, JPEG or WebP image smaller than 4.5 MB.",
        );
      const dataUrl = await readData(file);
      const decoded = await loadImage(dataUrl);
      if (mounted.current && job === imageJob.current)
        setImage({
          data: dataUrl.split(",")[1],
          mimeType: file.type,
          name: file.name.slice(0, 160),
          preview: dataUrl,
          width: decoded.naturalWidth,
          height: decoded.naturalHeight,
        });
    } catch (failure) {
      if (mounted.current && job === imageJob.current)
        setError(failure.message);
    }
  }
  async function prepareApprovedDesign() {
    if (busy) return;
    const job = ++imageJob.current;
    setBusy("Preparing preview");
    setError("");
    setSuccess("");
    try {
      const source = await loadImage(
        "/assets/noor-princess/approved-design.png",
      );
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1152;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context)
        throw new Error(
          "This browser could not prepare an image. Choose a prepared PNG instead.",
        );
      context.fillStyle = "#faf9f6";
      context.fillRect(0, 0, 1152, 1152);
      const size = Math.round(source.naturalHeight * 0.49);
      const left = Math.round(source.naturalWidth * 0.5 - size * 0.5);
      const top = Math.round(source.naturalHeight * 0.07);
      context.drawImage(source, left, top, size, size, 0, 0, 1152, 1152);
      const preview = canvas.toDataURL("image/png");
      const data = preview.split(",")[1];
      if (data.length * 0.75 > MAX_IMAGE_BYTES)
        throw new Error(
          "The prepared image is too large. Choose a smaller prepared PNG.",
        );
      if (mounted.current && job === imageJob.current) {
        setImage({
          data,
          mimeType: "image/png",
          name: "noor-approved-design-prepared.png",
          preview,
          width: 1152,
          height: 1152,
        });
        setImageProcessing("preserve");
        setSuccess(
          "Prepared locally. Review the square portrait below before creating an avatar. Nothing has been uploaded.",
        );
      }
    } catch (failure) {
      if (mounted.current && job === imageJob.current)
        setError(
          failure.message === "The image could not be opened."
            ? "The approved design is not available here yet. You can choose an image file instead."
            : failure.message,
        );
    } finally {
      if (mounted.current && job === imageJob.current) setBusy("");
    }
  }
  function createAvatar() {
    if (!image || request.current || busy) return;
    if (
      imageProcessing === "preserve" &&
      (image.mimeType !== "image/png" ||
        image.width !== 1152 ||
        image.height !== 1152)
    ) {
      setError(
        "To preserve the image, choose a prepared 1152 × 1152 opaque PNG, or explicitly allow Anam to adjust it.",
      );
      return;
    }
    void action(
      "Creating",
      "/api/avatar/create",
      {
        image: { data: image.data, mimeType: image.mimeType, name: image.name },
        name: name.trim() || "Noor",
        imageProcessing,
      },
      async (value, signal) => {
        if (!value.avatar?.id)
          throw new Error(
            "Anam did not return an avatar to select. Check your avatars before creating again.",
          );
        const created = value.avatar;
        setCreatedAvatar(created);
        setAvatarId(created.id);
        setAvatars((current) => [
          created,
          ...current.filter((item) => item.id !== created.id),
        ]);
        setImage(null);
        imageJob.current++;
        try {
          const selected = await apiFetch("/api/avatar/select", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ avatarId: created.id }),
            signal,
          });
          const confirmation = await selected.json().catch(() => null);
          signal.throwIfAborted();
          if (!selected.ok || !confirmation)
            throw new Error("Selection could not be confirmed.");
          await refreshStatus(signal);
          if (!mounted.current || signal.aborted) return;
          setSuccess(
            "Noor’s avatar was created and selected. Start an animated call to see her move.",
          );
          setCreatedAvatar(null);
          notify?.("Noor’s animated character is selected.");
        } catch {
          if (
            !mounted.current ||
            (signal.aborted && signal.reason !== "timeout")
          )
            return;
          setAvatarId(created.id);
          setError(
            "Your avatar was created, but selecting it could not be confirmed. Use the button below to select it; do not create it again.",
          );
          notify?.(
            "Noor’s avatar was created; selection still needs confirmation.",
          );
        }
      },
    );
  }
  const connected =
    status.configured === true ||
    status.hasKey === true ||
    ["ready", "configured"].includes(status.mode);
  const selectedName = status.avatar?.name || status.avatarName;
  const connectionError =
    error ||
    (!apiKey.trim() && status.mode === "unavailable" ? status.error : "");
  return (
    <section
      className="settings-section anam-connection"
      aria-labelledby={`${id}-title`}
    >
      <div className="anam-heading">
        <div>
          <h2 id={`${id}-title`}>Noor’s animated character</h2>
          <p>
            A moving face from your chosen image. Gemini keeps Noor’s Zephyr
            voice.
          </p>
        </div>
        <span className="anam-status" role="status">
          {busy
            ? `${busy}…`
            : status.mode === "ready"
              ? "Ready for animated calls"
              : connected
                ? "Choose an avatar"
                : status.mode === "loading"
                  ? "Checking connection…"
                  : "Connection needed"}
        </span>
      </div>
      {selectedName && <p className="anam-help">Selected: {selectedName}</p>}
      <form className="anam-key-form" onSubmit={connect}>
        <label htmlFor={`${id}-key`}>
          Anam API key
          <input
            id={`${id}-key`}
            type="password"
            value={apiKey}
            onChange={(event) => {
              setApiKey(event.target.value);
              setError("");
              setSuccess("");
            }}
            maxLength={2048}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={Boolean(busy)}
            placeholder="Paste your Anam API key"
            required
          />
        </label>
        <p className="anam-help">
          Saved privately by the app’s server on this Mac, outside browser
          learning data and exports. This field clears after each attempt.
        </p>
        <div className="anam-actions">
          <button
            type="submit"
            className="anam-button"
            disabled={Boolean(busy) || !apiKey.trim()}
          >
            {connected ? "Update Anam connection" : "Connect Anam"}
          </button>
          <a
            href="https://lab.anam.ai"
            target="_blank"
            rel="noopener noreferrer"
          >
            Create a free Anam account
          </a>
        </div>
      </form>
      {connectionError && (
        <p className="anam-error" role="alert">
          {connectionError}
        </p>
      )}
      {success && (
        <p className="anam-success" role="status">
          {success}
        </p>
      )}
      <p className="anam-help">
        Anam receives Noor’s generated speech to animate her face. Free-plan
        calls may be limited to three minutes. Your Anam account controls
        available minutes and creation capacity.
      </p>
      <details className="anam-options">
        <summary>Choose an existing avatar</summary>
        <button
          type="button"
          className="anam-text-button"
          disabled={!connected || Boolean(busy)}
          onClick={() => listAvatars(1)}
        >
          Load my Anam avatars
        </button>
        {avatars.length > 0 && (
          <div className="anam-avatar-list">
            {avatars.map((item) => (
              <label
                key={item.id}
                className={`anam-avatar-option${avatarId === item.id ? " is-selected" : ""}`}
              >
                <input
                  type="radio"
                  name={`${id}-avatar`}
                  value={item.id}
                  checked={avatarId === item.id}
                  onChange={() => setAvatarId(item.id)}
                  disabled={Boolean(busy)}
                />
                {safeImage(item.previewUrl) && (
                  <img src={safeImage(item.previewUrl)} alt="" loading="lazy" />
                )}
                <span>{item.name || "Unnamed avatar"}</span>
              </label>
            ))}
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            className="anam-text-button"
            onClick={() => listAvatars(page + 1)}
            disabled={Boolean(busy)}
          >
            Load more
          </button>
        )}
        <form onSubmit={selectAvatar}>
          <details className="anam-advanced">
            <summary>Use an avatar ID from Anam</summary>
            <label htmlFor={`${id}-avatar-id`}>
              Avatar ID
              <input
                id={`${id}-avatar-id`}
                value={avatarId}
                onChange={(event) => setAvatarId(event.target.value)}
                maxLength={200}
                autoComplete="off"
                spellCheck={false}
                disabled={Boolean(busy)}
              />
            </label>
            <p className="anam-help">
              Use the service ID from your Anam avatar, not a file name.
            </p>
          </details>
          <button
            type="submit"
            className="anam-button"
            disabled={!connected || Boolean(busy) || !avatarId.trim()}
          >
            Use selected avatar
          </button>
        </form>
      </details>
      {createdAvatar && (
        <div className="anam-created">
          <p className="anam-help">Created: {createdAvatar.name || "Noor"}</p>
          <button
            type="button"
            className="anam-button"
            disabled={Boolean(busy)}
            onClick={(event) => {
              setAvatarId(createdAvatar.id);
              void action(
                "Selecting",
                "/api/avatar/select",
                { avatarId: createdAvatar.id },
                async (_, signal) => {
                  await refreshStatus(signal);
                  if (!mounted.current || signal.aborted) return;
                  setCreatedAvatar(null);
                  setSuccess("Noor’s animated character is selected.");
                },
              );
            }}
          >
            Select the created avatar
          </button>
        </div>
      )}
      <details className="anam-options">
        <summary>Create animated Noor from an image</summary>
        <p className="anam-help">
          Prepare and review an image first. Only “Create animated Noor” uploads
          it to Anam. Use an image you have the right to use.
        </p>
        <div className="anam-actions">
          <button
            type="button"
            className="anam-text-button"
            onClick={prepareApprovedDesign}
            disabled={Boolean(busy)}
          >
            Prepare approved design
          </button>
          <label className="anam-file-button">
            Choose image file
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={chooseFile}
              disabled={Boolean(busy)}
            />
          </label>
        </div>
        {image && (
          <div className="anam-image-review">
            <img
              src={image.preview}
              alt="Image preview to review before creating Noor"
            />
            <div>
              <p>
                {image.width} × {image.height} ·{" "}
                {image.mimeType === "image/png"
                  ? "PNG"
                  : image.mimeType === "image/jpeg"
                    ? "JPEG"
                    : "WebP"}
              </p>
              <label htmlFor={`${id}-name`}>
                Avatar name
                <input
                  id={`${id}-name`}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={100}
                  disabled={Boolean(busy)}
                />
              </label>
              <label className="anam-checkbox">
                <input
                  type="checkbox"
                  checked={imageProcessing === "auto"}
                  onChange={(event) =>
                    setImageProcessing(
                      event.target.checked ? "auto" : "preserve",
                    )
                  }
                  disabled={Boolean(busy)}
                />
                Allow Anam to adjust this image for animation
              </label>
              <p className="anam-help">
                Keep unchecked to preserve a prepared 1152 × 1152, opaque PNG.
                Other images may need Anam’s adjustments, which can change
                appearance.
              </p>
              <button
                type="button"
                className="anam-button"
                onClick={createAvatar}
                disabled={!connected || Boolean(busy)}
              >
                Create animated Noor
              </button>
              <button
                type="button"
                className="anam-text-button"
                onClick={() => {
                  imageJob.current++;
                  setImage(null);
                }}
                disabled={Boolean(busy)}
              >
                Discard preview
              </button>
            </div>
          </div>
        )}
        {busy === "Creating" && (
          <p className="anam-help" role="status">
            Creating your avatar… This can take a little while. Please keep this
            page open.
          </p>
        )}
      </details>
    </section>
  );
}
export default AnamConnection;
