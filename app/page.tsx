import Hero from "@/components/hero"
import About from "@/components/about"
import Experience from "@/components/experience"
import Projects from "@/components/projects"
import Education from "@/components/education"
import References from "@/components/blog"
import Contact from "@/components/contact"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Umer Afeef | React Native Developer",
  description:
    "Portfolio of Umer Afeef, a React Native Developer specializing in cross-platform mobile apps, Firebase Authentication, REST APIs, JavaScript, and Unity with C#.",
}

export default function Home() {
  return (
    <div className="w-full">
      <Hero />
      <About />
      <Experience />
      <Projects />
      <Education />
      <References />
      <Contact />
    </div>
  )
}
