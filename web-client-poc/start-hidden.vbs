Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "D:\GAME\RO\web-client-poc"
sh.Run """D:\GAME\RO\Ragnarok-Portable\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe"" -S 127.0.0.1:8095 -t ""D:\GAME\RO\web-client-poc""", 0, False
