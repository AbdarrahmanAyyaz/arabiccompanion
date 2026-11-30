export const studentBuild = import.meta.env?.MODE === "student";

export const classNotionPage = studentBuild
  ? ""
  : "3dd2a61471dc81678298e00731a9c245";
