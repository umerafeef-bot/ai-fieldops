import { Card, CardContent } from "@/components/ui/card"
import { GraduationCap } from "lucide-react"

export default function Education() {
  return (
    <section id="education" className="py-20">
      <div className="container mx-auto px-4 md:px-6">
        <div className="space-y-12">
          <div className="space-y-4 text-center">
            <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">Education</h2>
            <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">Academic foundation in computer science and software engineering.</p>
          </div>
          <Card className="mx-auto max-w-3xl overflow-hidden">
            <CardContent className="p-0">
              <div className="flex items-center gap-4 bg-primary/10 p-6">
                <div className="rounded-full bg-primary/20 p-3"><GraduationCap className="h-8 w-8 text-primary" /></div>
                <div>
                  <h3 className="text-xl font-bold">BS Computer Science</h3>
                  <p className="text-muted-foreground">GIFT University, Gujranwala</p>
                  <p className="text-sm text-muted-foreground">Jan 2023 - Jan 2027 (Expected)</p>
                </div>
              </div>
              <div className="p-6">
                <h4 className="font-semibold">Relevant Coursework</h4>
                <p className="mt-2 text-muted-foreground">Algorithms, Data Structures, System Design</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  )
}
