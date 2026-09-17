import { Card, CardContent } from "@/components/ui/card"
import { Gamepad2, Smartphone, Sparkles, Server } from "lucide-react"

export default function About() {
  const features = [
    {
      icon: <Smartphone className="h-10 w-10 text-primary" />,
      title: "Mobile App Development",
      description: "Cross-platform Android and iOS apps built with React Native, JavaScript, and Firebase",
    },
    {
      icon: <Gamepad2 className="h-10 w-10 text-primary" />,
      title: "Unity Game Development",
      description: "Production-ready mobile apps with authentication, REST APIs, and secure payments",
    },
    {
      icon: <Server className="h-10 w-10 text-primary" />,
      title: "REST APIs & ERP",
      description: "Secure REST API integrations and enterprise resource planning modules",
    },
    {
      icon: <Sparkles className="h-10 w-10 text-primary" />,
      title: "AI Automation & UI/UX",
      description: "AI-driven automation workflows paired with clean, user-centric interface design",
    },
  ]

  return (
    <div className="w-full bg-muted/30">
      <section id="about" className="py-20 w-full">
        <div className="container px-4 md:px-6 mx-auto">
          <div className="space-y-12">
            <div className="space-y-4 text-center">
              <h2 className="text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">About Me</h2>
              <p className="mx-auto max-w-[700px] text-muted-foreground md:text-xl/relaxed lg:text-base/relaxed xl:text-xl/relaxed">
                BS Computer Science student and React Native Developer focused on cross-platform mobile development, Firebase Authentication, REST APIs, and production-ready Android and iOS applications.
              </p>
            </div>

            <div className="mx-auto max-w-3xl text-center">
              <p className="text-muted-foreground md:text-lg/relaxed lg:text-base/relaxed xl:text-lg/relaxed">
                Proficient in REST APIs, UI/UX design, and R&amp;D, I have a proven track record of ensuring app
                stability and streamlining secure transactions through seamless cross-functional collaboration. Alongside
                mobile development, I craft games in Unity with C# — designing gameplay mechanics, physics systems, and
                polished player experiences. I combine engineering discipline with creative problem-solving to ship
                products that feel great to use and play.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-12">
              {features.map((feature, index) => (
                <div key={index} className="animate-in">
                  <Card className="h-full transition-all duration-300 hover:shadow-lg hover:border-primary/50">
                    <CardContent className="p-6 flex flex-col items-center text-center space-y-4">
                      <div className="p-2 rounded-full bg-primary/10">{feature.icon}</div>
                      <h3 className="text-xl font-bold">{feature.title}</h3>
                      <p className="text-muted-foreground">{feature.description}</p>
                    </CardContent>
                  </Card>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
