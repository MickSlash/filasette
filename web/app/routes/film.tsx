import { Outlet } from "@remix-run/react";

export default function MovieLayout() {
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
