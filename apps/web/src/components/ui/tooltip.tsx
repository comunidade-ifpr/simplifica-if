/**
 * Tooltip (o do Base UI): dica curta ao passar o mouse ou focar, sem roubar cliques. Aceita `render` no
 * gatilho para funcionar dentro de cabeçalhos clicáveis sem aninhar botões.
 */
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import { cn } from "~/lib/utils";

const TooltipProvider = TooltipPrimitive.Provider;
const Tooltip = TooltipPrimitive.Root;
const TooltipTrigger = TooltipPrimitive.Trigger;

function TooltipContent({
  className,
  children,
  align = "center",
  side = "top",
  sideOffset = 6,
  ...props
}: TooltipPrimitive.Popup.Props & {
  align?: TooltipPrimitive.Positioner.Props["align"];
  side?: TooltipPrimitive.Positioner.Props["side"];
  sideOffset?: TooltipPrimitive.Positioner.Props["sideOffset"];
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner align={align} side={side} sideOffset={sideOffset} className="z-[140]">
        <TooltipPrimitive.Popup
          className={cn(
            "max-w-xs origin-(--transform-origin) rounded-md bg-foreground px-2.5 py-1 text-background text-micro shadow-md transition-opacity duration-150 motion-reduce:transition-none data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 [-webkit-app-region:no-drag]",
            className,
          )}
          {...props}
        >
          {children}
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

export { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent };
