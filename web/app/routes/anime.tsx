import { Outlet } from "@remix-run/react";

export default function AnimeLayout() {
  return (
    <>
    <div>
      <main className="w-full h-auto">
        <Outlet />
      </main>
    </div>
    </>
  );
}
