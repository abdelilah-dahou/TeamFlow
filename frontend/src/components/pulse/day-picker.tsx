import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localDate, shiftDate } from "./format";

/** Goes through the days. */
export function DayPicker({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  return (
    <div className="flex items-center gap-1.5 max-sm:flex-row-reverse">
      {value !== localDate() && (
        <Button variant="ghost" onClick={() => onChange(localDate())}>
          Today
        </Button>
      )}
      <div className="flex items-center gap-1.5">
        <Button variant="secondary" className="w-10 px-0" aria-label="Previous day" onClick={() => onChange(shiftDate(value, -1))}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Input type="date" aria-label="Day" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="w-40" />
        <Button variant="secondary" className="w-10 px-0" aria-label="Next day" onClick={() => onChange(shiftDate(value, 1))}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
