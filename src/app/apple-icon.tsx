import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#14181F",
          borderRadius: 36,
          border: "8px solid #D97706",
        }}
      >
        <svg width="128" height="128" viewBox="0 0 32 32" fill="none">
          <path d="M5 23H27" stroke="#47505E" strokeWidth="1.8" strokeDasharray="2 2" />
          <path
            d="M5 23C9 23 11.5 18.5 14.5 14C17 10.5 20.5 8 27 7"
            stroke="#F59E0B"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="15.2" cy="13.5" r="3.2" fill="#10B981" stroke="#14181F" strokeWidth="1.4" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
