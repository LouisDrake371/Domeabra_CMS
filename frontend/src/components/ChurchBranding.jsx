import { useEffect, useState } from "react";
import { Church } from "lucide-react";

import apiClient from "../api/apiClient";

// ==========================================
// DEFAULT CHURCH BRANDING
// ==========================================

const DEFAULT_BRANDING = {
  churchName: "Domeabra Church",
  logoSrc: "",
};

const LOGO_PATH =
  /^\/uploads\/church-logos\/logo-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/;

// ==========================================
// VALIDATE BRANDING RESPONSE
// ==========================================

function resolveBranding(data, origin) {
  if (
    data?.success !== true ||
    !data.branding
  ) {
    throw new Error(
      "Invalid branding response."
    );
  }

  const {
    church_name,
    logo_url,
  } = data.branding;

  return {
    churchName:
      typeof church_name === "string" &&
      church_name.trim() &&
      church_name.length <= 150
        ? church_name.trim()
        : DEFAULT_BRANDING.churchName,

    logoSrc:
      typeof logo_url === "string" &&
      LOGO_PATH.test(logo_url)
        ? new URL(logo_url, origin).href
        : "",
  };
}

// ==========================================
// CHURCH BRANDING HOOK
// ==========================================

export function useChurchBranding() {
  const [branding, setBranding] =
    useState(DEFAULT_BRANDING);

  useEffect(() => {
    let controller;

    const loadBranding = async () => {
      controller?.abort();

      const current = new AbortController();

      controller = current;

      try {
        const endpoint = new URL(
          apiClient.getUri({
            url: "/church-logo/branding",
          }),
          window.location.origin
        );

        if (
          !["http:", "https:"].includes(
            endpoint.protocol
          )
        ) {
          throw new Error(
            "Invalid branding endpoint."
          );
        }

        // Public branding does not require
        // an authentication token.

        const response = await fetch(
          endpoint.href,
          {
            method: "GET",
            credentials: "omit",
            cache: "no-store",
            signal: current.signal,
          }
        );

        if (!response.ok) {
          throw new Error(
            "Unable to load church branding."
          );
        }

        const data = await response.json();

        if (!current.signal.aborted) {
          setBranding(
            resolveBranding(
              data,
              endpoint.origin
            )
          );
        }
      } catch {
        if (!current.signal.aborted) {
          setBranding(DEFAULT_BRANDING);
        }
      }
    };

    // Load branding when the component opens.

    loadBranding();

    // Refresh after successful church settings
    // or logo updates.

    window.addEventListener(
      "domeabra:branding-updated",
      loadBranding
    );

    // Refresh when returning to the browser tab.

    window.addEventListener(
      "focus",
      loadBranding
    );

    // Clean up pending requests and listeners.

    return () => {
      controller?.abort();

      window.removeEventListener(
        "domeabra:branding-updated",
        loadBranding
      );

      window.removeEventListener(
        "focus",
        loadBranding
      );
    };
  }, []);

  return branding;
}

// ==========================================
// CHURCH LOGO IMAGE
// ==========================================

function LogoImage({
  src,
  size,
  iconSize,
}) {
  const [failed, setFailed] =
    useState(false);

  // Display the default church icon
  // when there is no valid logo.

  if (!src || failed) {
    return (
      <Church
        size={iconSize}
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{
        display: "block",
        width: size,
        height: size,
        maxWidth: "100%",
        maxHeight: "100%",
        objectFit: "contain",
        backgroundColor: "#ffffff",
        borderRadius: 6,
        padding: 2,
        boxSizing: "border-box",
      }}
    />
  );
}

// ==========================================
// REUSABLE CHURCH BRAND LOGO
// ==========================================

export function ChurchBrandLogo({
  src,
  size = 40,
  iconSize = 28,
}) {
  return (
    <LogoImage
      key={src || "default"}
      src={src}
      size={size}
      iconSize={iconSize}
    />
  );
}