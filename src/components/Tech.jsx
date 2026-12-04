import { BallCanvas } from "./canvas";
import { useTouchLayout } from "./canvas/useTouchLayout.js";
import { SectionWrapper } from "../hoc";

import { useTranslation } from "react-i18next";

const Tech = () => {
  const { t } = useTranslation("global");
  const touchLayout = useTouchLayout();
  return (
    <div className="flex flex-row flex-wrap justify-center gap-10">
      {Object.entries(
        t("Experience.Technologies", { returnObjects: true })
      ).map((technology) => (
        <div className="w-28 h-28" key={technology[1].name}>
          {touchLayout ? (
            <div className="flex h-full w-full items-center justify-center rounded-full bg-[#fff8eb] p-5">
              <img
                src={technology[1].icon}
                alt={technology[1].name}
                className="h-full w-full object-contain"
                loading="lazy"
              />
            </div>
          ) : (
            <BallCanvas icon={technology[1].icon} />
          )}
        </div>
      ))}
    </div>
  );
};

export default SectionWrapper(Tech, "Tech");
