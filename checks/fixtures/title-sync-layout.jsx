import React from "react";
import { createRoot } from "react-dom/client";
import "../../src/App.css";
import "../../src/v5.css";
import "../../src/v6.css";
import "../../src/v7.css";
import ListEditor from "../../src/ListEditor.jsx";

const notice = new URLSearchParams(location.search).get("notice") || "";
createRoot(document.getElementById("root")).render(<ListEditor
  anime={{ title: { english: "A Very Long Anime Title for the List Editor" }, episodes: 24 }}
  aniListId={5114}
  malId={5114}
  bannerImage="https://s4.anilist.co/banner/example.svg"
  initialSyncNotice={notice}
  onClose={() => {}}
/>);
