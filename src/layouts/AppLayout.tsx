import SiteHeader from "./SiteHeader.js";

interface AppLayoutProps {
    children: React.ReactNode;
    showHeader?: boolean;
}

export default function AppLayout({ children, showHeader = true }: AppLayoutProps) {
    return (
        <div className="app-shell">
            {showHeader && <SiteHeader />}
            {children}
        </div>
    );
}
