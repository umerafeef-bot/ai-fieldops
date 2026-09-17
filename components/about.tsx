import { Card, CardContent } from "@/components/ui/card"

export default function About() {
  return (
    <section id="about" className="py-20">
      <div className="container mx-auto px-4 md:px-6">
        <div className="space-y-12">
          <div className="space-y-4 text-center"><h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">About Me</h2><p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">Building practical software with intelligent automation at the core.</p></div>
          <Card className="mx-auto max-w-3xl"><CardContent className="p-6 md:p-8"><p className="text-lg leading-8 text-muted-foreground">BS Computer Science student at GIFT University, Gujranwala, with hands-on experience in AI automation, cross-platform mobile development, Firebase Authentication, REST APIs and interactive web projects. Interested in GenAI/LLM applications and automation workflows, with practical experience building and shipping software projects.</p></CardContent></Card>
        </div>
      </div>
    </section>
  )
}
