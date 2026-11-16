package com.chitterChatter.chat;

import java.util.List;

import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.SendTo;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.RestController;

import com.chitterChatter.Message.MessageModel;
import com.chitterChatter.Message.MessageService;
import com.chitterChatter.User.UserModel;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;



@RequestMapping("/chat")
@RestController
@RequiredArgsConstructor 
public class ChatController {
    private final ChatRepository chatRepository;
    private final MessageService messageService;
    private final ChatService chatService;

    @MessageMapping("/chat.send")
    @SendTo("/topic/chat.{chatId}")
    public MessageModel sendMessage(MessageModel message){
        MessageModel savedMessage = messageService.saveMessage(message);
        return savedMessage;

    }

    @GetMapping("/members")
    @ResponseBody
    public List<UserModel> getMemberList(@RequestParam  Integer chatId) {
        return chatRepository.findMembersByChatId(chatId);
    }

    @PostMapping("/join")
    public ChatModel joinGroupChat(@Valid @RequestParam Integer chatId, @RequestParam  Integer userId){
        return chatService.joinGroupchat(chatId,userId);
    }
}
