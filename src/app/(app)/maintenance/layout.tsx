import MaintenanceBoard from "./board";

// The board stays mounted while an item is open, so the item window sits on top of it
// and closing it lands right back where you were (like the Projects board).
export default function MaintenanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MaintenanceBoard />
      {children}
    </>
  );
}
