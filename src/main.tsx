import React from "react"
import ReactDOM from "react-dom/client"
import App from "./StudentAccess"
import DemoWallet from "./DemoWallet"
import DemoScanner from "./DemoScanner"
import "./index.css"
import "./stores.css"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {location.pathname.startsWith("/demo-pay/") ? <DemoWallet /> : location.pathname === "/demo-scan" ? <DemoScanner /> : <App />}
  </React.StrictMode>,
)
