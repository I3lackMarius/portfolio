import React from "react";
import { Tilt } from "react-tilt";
import { motion } from "framer-motion";

import { styles } from "../styles";
import { portfolioProjects } from "./featuredProjects.js";
import legacyProjects from "./legacyProjects.json";
import { SectionWrapper } from "../hoc";
import { fadeIn, textVariant } from "../utils/motion";

import { useTranslation } from "react-i18next";

const ProjectCard = ({
  name,
  description,
  tags,
  image,
  source_code_link,
  href,
  action,
  status,
}) => {
  const link = href || source_code_link;
  return (
    <article className="w-full sm:w-auto">
      <Tilt
        options={{
          max: 45,
          scale: 1,
          speed: 450,
        }}
        className="bg-tertiary p-5 rounded-2xl sm:w-[360px] w-full"
      >
        <div className="relative w-full h-[230px]">
          <img
            src={image}
            alt=""
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover rounded-2xl"
          />

          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer"
              aria-label={`${action}: ${name}`}
              className="absolute right-3 top-3 rounded-full bg-[#080f1c] px-4 py-2 text-sm text-white ring-1 ring-white/30 hover:ring-white/80"
            >{action} ↗</a>
          )}
          {status && (
            <span className="absolute right-3 top-3 rounded-full bg-[#080f1c] px-4 py-2 text-sm text-white ring-1 ring-white/30">
              {status}
            </span>
          )}
        </div>

        <div className="mt-5">
          <h3 className="text-white font-bold text-[24px]">{name}</h3>
          <p className="mt-2 text-secondary text-[14px]">{description}</p>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <p
              key={`${name}-${tag.name}`}
              className={`text-[14px] ${tag.color}`}
            >
              #{tag.name}
            </p>
          ))}
        </div>
      </Tilt>
    </article>
  );
};

const Works = () => {
  const { t, i18n } = useTranslation("global");
  const language = i18n.resolvedLanguage || i18n.language;
  const locale = language?.toLowerCase().startsWith("it") ? "it" : "gb";
  const projects = portfolioProjects(language, t("Works.Projects", { returnObjects: true }), legacyProjects[locale]);
  return (
    <>
      <motion.div variants={textVariant()}>
        <p className={`${styles.sectionSubText} `}>{t("Works.Description1")}</p>
        <h2 className={`${styles.sectionHeadText}`}>{t("Works.Title")}</h2>
      </motion.div>

      <div className="w-full flex">
        <motion.p
          variants={fadeIn("", "", 0.1, 1)}
          className="mt-3 text-secondary text-[17px] max-w-3xl leading-[30px]"
        >
          {t("Works.Description2")}
        </motion.p>
      </div>

      <div className="mt-20 flex flex-wrap gap-7">
        {projects.map((project) => (
          <ProjectCard key={project.id} {...project} />
        ))}
      </div>
    </>
  );
};

export default SectionWrapper(Works, "Works");
